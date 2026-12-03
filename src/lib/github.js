import { OAuthApp, Octokit } from "octokit";

export const GITHUB_OAUTH_SCOPES = ["public_repo", "read:user", "user:email"];

let cachedOAuthApp = null;

/**
 * Returns a configured Octokit OAuthApp instance, validating required credentials.
 */
export function getGitHubOAuthApp() {
    const clientId = process.env.GITHUB_CLIENT_ID;
    const clientSecret = process.env.GITHUB_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
        throw new Error("GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET must be set.");
    }

    if (!cachedOAuthApp) {
        cachedOAuthApp = new OAuthApp({
            clientType: "oauth-app",
            clientId,
            clientSecret,
            defaultScopes: GITHUB_OAUTH_SCOPES,
        });
    }

    return cachedOAuthApp;
}

/**
 * Creates a per-user Octokit client authenticated with a decrypted OAuth token.
 */
export function createUserOctokit(accessToken) {
    return new Octokit({ auth: accessToken });
}

/**
 * Fetches the authenticated GitHub user profile and resolves primary verified email
 * when the public profile email is hidden.
 */
export async function fetchGitHubProfile(accessToken) {
    const octokit = createUserOctokit(accessToken);
    const { data: profile } = await octokit.rest.users.getAuthenticated();

    let email = profile.email ?? null;
    if (!email) {
        const { data: emails } = await octokit.rest.users.listEmailsForAuthenticatedUser();
        const primary =
            emails.find((entry) => entry.primary && entry.verified) ??
            emails.find((entry) => entry.verified) ??
            emails[0];
        email = primary?.email ?? null;
    }

    return {
        githubId: profile.id,
        username: profile.login,
        name: profile.name ?? null,
        email,
        avatarUrl: profile.avatar_url ?? null,
    };
}

/**
 * Lists repositories accessible to the authenticated user via Octokit.
 */
export async function listUserRepositories(accessToken, { page = 1, perPage = 30 } = {}) {
    const octokit = createUserOctokit(accessToken);
    const { data: repos } = await octokit.rest.repos.listForAuthenticatedUser({
        visibility: "public",
        sort: "updated",
        direction: "desc",
        page,
        per_page: perPage,
    });

    return repos.map((repo) => ({
        githubRepoId: repo.id,
        name: repo.name,
        fullName: repo.full_name,
        owner: repo.owner.login,
        description: repo.description,
        isPrivate: repo.private,
        defaultBranch: repo.default_branch,
        language: repo.language,
        stars: repo.stargazers_count,
        htmlUrl: repo.html_url,
        updatedAt: repo.updated_at,
    }));
}
