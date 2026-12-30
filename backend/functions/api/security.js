const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEYLEN = 64;
export async function queryRows(statement) {
    const result = await statement.all();
    return result.results ?? [];
}
export function randomHex(bytes) {
    const arr = crypto.getRandomValues(new Uint8Array(bytes));
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}
export async function hashPassword(password) {
    const salt = randomHex(16);
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const raw = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' }, keyMaterial, PBKDF2_KEYLEN * 8);
    const hash = Array.from(new Uint8Array(raw), b => b.toString(16).padStart(2, '0')).join('');
    return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${salt}$${hash}`;
}
export async function verifyPassword(password, stored) {
    const parts = stored.split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256')
        return false;
    const iterations = parseInt(parts[1], 10);
    const salt = parts[2];
    const hash = parts[3];
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const raw = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations, hash: 'SHA-256' }, keyMaterial, PBKDF2_KEYLEN * 8);
    const computed = Array.from(new Uint8Array(raw), b => b.toString(16).padStart(2, '0')).join('');
    return computed === hash;
}
export function generateToken() {
    return randomHex(32);
}
export function nowIso() {
    return new Date().toISOString();
}
export function addDays(date, days) {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
}
// ============================================================
