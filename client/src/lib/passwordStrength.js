/** Cosmetic score for new-password UI (Sprint 15). Backend enforces its own policy. */
export function checkPasswordStrength(password) {
    let s = 0;
    if (password.length >= 8)
        s += 1;
    if (/[A-Z]/.test(password))
        s += 1;
    if (/\d/.test(password))
        s += 1;
    if (/[^A-Za-z0-9]/.test(password))
        s += 1;
    const score = Math.min(4, s);
    const label = score <= 1 ? "Weak" : score === 2 ? "Fair" : score === 3 ? "Good" : "Strong";
    return { score, label };
}
