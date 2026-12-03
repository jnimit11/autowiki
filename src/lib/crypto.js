import crypto from "node:crypto";

const AES_ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getEncryptionKey() {
    const rawKey = process.env.TOKEN_ENCRYPTION_KEY;
    if (!rawKey) {
        throw new Error("TOKEN_ENCRYPTION_KEY is not set in environment variables.");
    }

    if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
        return Buffer.from(rawKey, "hex");
    }

    const base64Buf = Buffer.from(rawKey, "base64");
    if (base64Buf.length === 32 && base64Buf.toString("base64") === rawKey) {
        return base64Buf;
    }

    // Derive a fixed 32-byte key if a passphrase string is provided.
    return crypto.createHash("sha256").update(rawKey).digest();
}

/**
 * Encrypts a UTF-8 string using AES-256-GCM and encodes it as `iv:authTag:ciphertext`.
 */
export function encryptText(plaintext) {
    const key = getEncryptionKey();
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(AES_ALGORITHM, key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypts a payload created by `encryptText`.
 */
export function decryptText(payload) {
    const parts = typeof payload === "string" ? payload.split(":") : [];
    if (parts.length !== 3) {
        throw new Error("Invalid encrypted token format.");
    }

    const [ivHex, authTagHex, ciphertextHex] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(
        AES_ALGORITHM,
        key,
        Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

    const decrypted = Buffer.concat([
        decipher.update(Buffer.from(ciphertextHex, "hex")),
        decipher.final(),
    ]);

    return decrypted.toString("utf8");
}

export function generateRandomToken(byteLength = 32) {
    return crypto.randomBytes(byteLength).toString("hex");
}

export function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

export function safeEqual(a, b) {
    if (typeof a !== "string" || typeof b !== "string") {
        return false;
    }

    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) {
        return false;
    }

    return crypto.timingSafeEqual(bufA, bufB);
}
