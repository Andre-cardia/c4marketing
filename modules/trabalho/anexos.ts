import { supabase, supabaseOrigin } from '../../lib/supabase';

const bucket = 'task-attachments';
const legacyPrefix = '/storage/v1/object/public/' + bucket + '/';

export function attachmentPath(reference: string, origin: string): string {
    let path = reference;
    if (!reference.startsWith('task:')) {
        const url = new URL(reference);
        if (url.origin !== origin || !url.pathname.startsWith(legacyPrefix)) throw new Error('Anexo inválido.');
        path = decodeURIComponent(url.pathname.slice(legacyPrefix.length));
    } else {
        path = reference.slice(5);
    }
    if (!path || path.includes('%') || path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..')) {
        throw new Error('Caminho de anexo inválido.');
    }
    return path;
}

export async function uploadAttachment(project: number, file: File) {
    const extension = file.name.match(/\.[a-z0-9]{1,10}$/i)?.[0] ?? '';
    const path = project + '/' + crypto.randomUUID() + extension;
    const { error } = await supabase.storage.from(bucket).upload(path, file);
    if (error) throw error;
    return { name: file.name, url: 'task:' + path };
}

export async function downloadAttachment(file: { name: string; url: string }) {
    const path = attachmentPath(file.url, supabaseOrigin);
    const { data, error } = await supabase.storage.from(bucket).download(path);
    if (error || !data) throw new Error('Anexo indisponível.');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(data);
    link.download = file.name || 'anexo';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
