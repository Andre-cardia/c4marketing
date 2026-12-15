import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
// Use the same web ASN.1 classes as PKI.js. Its Node build keys the crypto
// engine by process.pid, which is undefined in the hosted Edge runtime.
import { fromBER } from 'https://esm.sh/asn1js@3.0.6?target=es2022';
import { Certificate, ContentInfo, SignedData } from 'https://esm.sh/pkijs@3.3.3?target=es2022&deps=asn1js@3.0.6';
import { govIntermediate, govIssuer, govRoot } from './govbr.ts';

export const digest = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

export function readPdf(value: string) {
    if (typeof value !== 'string' || value.length > 7_000_000) throw new Error('PDF excede 5 MB');
    const bytes = Buffer.from(value, 'base64');
    if (
        bytes.toString('ascii', 0, 5) !== '%PDF-' || bytes.length > 5 * 1024 * 1024 ||
        !bytes.subarray(-48).toString().trimEnd().endsWith('%%EOF')
    ) throw new Error('PDF inválido');
    return bytes;
}

const certificate = (der: string) => Certificate.fromBER(Buffer.from(der, 'base64'));
const fingerprint = (cert: Certificate) => digest(new Uint8Array(cert.toSchema(true).toBER(false)));
const govRootId = fingerprint(certificate(govRoot));

export function signatureMethods(allowGov: boolean) {
    const icp = Deno.env.get('ICP_BRASIL_ROOTS_DER_BASE64')?.trim();
    return { govbr: allowGov, icp: !!icp };
}

export function trustedRoots(allowGov: boolean) {
    const icp = Deno.env.get('ICP_BRASIL_ROOTS_DER_BASE64')?.trim();
    const roots = icp ? icp.split(',').map(certificate) : [];
    if (allowGov) roots.push(certificate(govRoot));
    if (!roots.length) throw new Error('Raízes de assinatura ausentes');
    return roots;
}

// Require each signer to append a revision of this exact file. Verify the
// detached CMS and the certificate path. Revocation, identity, mandates and
// visible PDF revisions also require the independent ITI review.
export async function verifyRevision(original: string, updated: string, allowGov = false) {
    const previous = readPdf(original), bytes = readPdf(updated);
    if (!previous.equals(bytes.subarray(0, previous.length))) throw new Error('Versão divergente');
    const added = bytes.subarray(previous.length).toString('latin1');
    const ranges = [...added.matchAll(/\/ByteRange\s*\[\s*0\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)];
    if (ranges.length !== 1 || !/\/SubFilter\s*\/(ETSI\.CAdES\.detached|adbe\.pkcs7\.detached)\b/.test(added)) {
        throw new Error('Assinatura incremental ausente');
    }
    const [start, end, tail] = ranges[0].slice(1).map(Number);
    const gap = bytes.subarray(start, end).toString('latin1');
    if (
        start < previous.length || end + tail !== bytes.length || !/^<[a-f\d]+>$/i.test(gap) ||
        !/\/Contents\s*$/.test(bytes.subarray(start - 60, start).toString('latin1'))
    ) {
        throw new Error('Cobertura inválida');
    }
    const cms = new ContentInfo({ schema: fromBER(Buffer.from(gap.slice(1, -1), 'hex')).result });
    const signed = new SignedData({ schema: cms.content });
    if (
        signed.signerInfos.length !== 1 || signed.encapContentInfo.eContent ||
        !['2.16.840.1.101.3.4.2.1', '2.16.840.1.101.3.4.2.2', '2.16.840.1.101.3.4.2.3'].includes(
            signed.signerInfos[0].digestAlgorithm.algorithmId,
        )
    ) {
        throw new Error('CMS incompatível');
    }
    const data = new Uint8Array(Buffer.concat([bytes.subarray(0, start), bytes.subarray(end)])).buffer;
    // The portal can omit CA certificates from CMS. Never trust an embedded root.
    if (allowGov && signed.certificates) {
        for (const ca of [certificate(govIssuer), certificate(govIntermediate)]) {
            if (!signed.certificates.some(c => c instanceof Certificate && fingerprint(c) === fingerprint(ca))) {
                signed.certificates.push(ca);
            }
        }
    }
    const result = await signed.verify({
        signer: 0,
        data,
        checkChain: true,
        trustedCerts: trustedRoots(allowGov),
        extendedMode: true,
    });
    if (!result.signatureVerified || !result.signerCertificateVerified || !result.signerCertificate) {
        throw new Error('Assinatura não verificada');
    }
    const cert = result.signerCertificate;
    const root = result.certificatePath?.at(-1);
    if (!root) throw new Error('Cadeia de certificação incompleta');
    const rootId = fingerprint(root);
    const gov = rootId === govRootId;
    if (gov && !allowGov) throw new Error('Versão restrita à ICP-Brasil');
    return {
        method: gov ? 'govbr' : 'icp_brasil',
        root: rootId,
        certificate: fingerprint(cert),
        subject: cert.subject.typesAndValues.find((v) => v.type === '2.5.4.3')?.value.valueBlock.value,
        sha256: digest(bytes),
    };
}
