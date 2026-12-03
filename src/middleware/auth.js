import { prisma } from "../lib/prisma.js";
import { hashToken } from "../lib/crypto.js";

export const SESSION_COOKIE_NAME = "autowiki_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getSessionCookieOptions() {
    return {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: SESSION_TTL_MS,
    };
}

/**
 * Validates the HTTP-only session cookie against Prisma and attaches `req.user`.
 */
export async function requireAuth(req, res, next) {
    try {
        const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
        if (!rawToken) {
            return res.status(401).json({ error: "Authentication required." });
        }

        const session = await prisma.session.findUnique({
            where: { tokenHash: hashToken(rawToken) },
            include: {
                user: {
                    select: {
                        id: true,
                        githubId: true,
                        username: true,
                        name: true,
                        email: true,
                        avatarUrl: true,
                        createdAt: true,
                    },
                },
            },
        });

        if (!session || session.expiresAt <= new Date()) {
            if (session) {
                await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
            }
            res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
            return res.status(401).json({ error: "Session expired or invalid." });
        }

        req.user = session.user;
        req.sessionId = session.id;
        return next();
    } catch (error) {
        return next(error);
    }
}
