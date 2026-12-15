export const STATES = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

export const addressFields = [
    ['cep', 'CEP', 9],
    ['street', 'Logradouro', 140],
    ['number', 'Número', 20],
    ['complement', 'Complemento (opcional)', 90],
    ['district', 'Bairro', 80],
    ['city', 'Município', 80],
    ['state', 'UF', 2],
] as const;

export type ContractAddress = Record<typeof addressFields[number][0], string>;

export function parseContractAddress(input: unknown): ContractAddress {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Informe o endereço da contratante.');
    const result = {} as ContractAddress;
    for (const [key, label, limit] of addressFields) {
        const raw = (input as Record<string, unknown>)[key] ?? '';
        const value = typeof raw === 'string' ? raw.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
        if ((!value && key !== 'complement') || value.length > limit ||
            /[^\x20-\x7e\xa0-\xff]/.test(value) || (value && !/[a-zA-Z0-9À-ÿ]/.test(value))) {
            throw new Error('Confira o campo ' + label + '.');
        }
        result[key] = value;
    }
    if (!/^\d{5}-?\d{3}$/.test(result.cep) || /^00000-?000$/.test(result.cep)) {
        throw new Error('Informe um CEP com oito dígitos.');
    }
    result.cep = result.cep.replace(/^(\d{5})-?(\d{3})$/, '$1-$2');
    result.state = result.state.toUpperCase();
    if (!STATES.includes(result.state)) throw new Error('Selecione uma UF válida.');
    return result;
}

export function formatContractAddress(a: ContractAddress) {
    return [a.street, a.number, a.complement, a.district, a.city + '/' + a.state, 'CEP ' + a.cep].filter(Boolean).join(', ');
}
