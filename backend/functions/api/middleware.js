export function requireAuth(c) {
    const token = c.get('token');
    if (!token)
        throw new Error('Tidak terautentikasi');
    const session = c.get('session');
    if (!session)
        throw new Error('Sesi tidak valid atau kadaluarsa');
    return session;
}
export function requireRole(...roles) {
    return (c) => {
        const session = requireAuth(c);
        if (!roles.includes(session.peran)) {
            throw new Error('Akses ditolak untuk peran Anda');
        }
        return session;
    };
}
