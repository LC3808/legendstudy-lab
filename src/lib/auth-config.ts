export const legendStudySupabaseUrl = "https://stlhijzpjfgwwdgunlsd.supabase.co";

export const supportedSocialProviders = ["google", "apple", "kakao"] as const;
export type SocialProvider = (typeof supportedSocialProviders)[number];

type AuthEnvironment = {
  url?: string;
  publishableKey?: string;
  providers?: string;
  approvedPreviewOrigin?: string;
  approvedPreviewSupabaseUrl?: string;
  localQaEnabled?: string;
  privateQaOrigin?: string;
  app96Enabled?: string;
};

export type BrowserAuthConfig = {
  url: string;
  publishableKey: string;
  socialProviders: SocialProvider[];
};

function parseProviders(value: string | undefined): SocialProvider[] {
  if (!value) return [];

  const allowed = new Set<string>(supportedSocialProviders);
  const selected = value
    .split(",")
    .map((provider) => provider.trim().toLowerCase())
    .filter((provider): provider is SocialProvider => allowed.has(provider));

  return [...new Set(selected)];
}

/**
 * The build declares one exact Preview origin/project pair. Location only checks
 * that declaration; query strings, storage and callers cannot choose a project.
 * Production is permanently bound to its existing project. Missing config closes auth.
 */
export function getBrowserAuthConfig(
  environment: AuthEnvironment = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    providers: process.env.NEXT_PUBLIC_SUPABASE_AUTH_PROVIDERS,
    approvedPreviewOrigin: process.env.NEXT_PUBLIC_AUTH_PREVIEW_ORIGIN,
    approvedPreviewSupabaseUrl: process.env.NEXT_PUBLIC_AUTH_PREVIEW_SUPABASE_URL,
    localQaEnabled: process.env.NEXT_PUBLIC_LOCAL_QA_ENABLED,
    privateQaOrigin: process.env.NEXT_PUBLIC_APP96_PRIVATE_ORIGIN,
    app96Enabled: process.env.NEXT_PUBLIC_APP96_QA,
  },
  origin: string | undefined = typeof window === "undefined" ? undefined : window.location.origin,
): BrowserAuthConfig | null {
  const url = environment.url?.trim().replace(/\/$/, "");
  const publishableKey = environment.publishableKey?.trim();

  // A private artifact must fail closed if served from the public domain.
  // Access at the edge and per-account RPC authorization remain mandatory.
  const host = environment.privateQaOrigin;
  const privateQA = host === "https://app96-qa.legendstudy.com" && origin === host
    && environment.app96Enabled === "true" && url === legendStudySupabaseUrl
    && !environment.approvedPreviewOrigin && !environment.approvedPreviewSupabaseUrl
    && environment.localQaEnabled !== "true";
  if (host && !privateQA) return null;
  const production = origin === "https://lab.legendstudy.com" && url === legendStudySupabaseUrl;
  const previewOrigin = environment.approvedPreviewOrigin;
  const previewUrl = environment.approvedPreviewSupabaseUrl;
  const preview = !!previewOrigin && /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.pages\.dev$/.test(previewOrigin)
    && origin === previewOrigin && !!previewUrl
    && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(previewUrl)
    && previewUrl !== legendStudySupabaseUrl && url === previewUrl;

  // Explicit synthetic QA build only. Neither a production origin nor a remote
  // database can enter this branch; query strings/storage cannot opt in.
  const localQa = environment.localQaEnabled === "true"
    && origin === "http://127.0.0.1:4308"
    && url === "http://127.0.0.1:54321";

  if ((!production && !preview && !localQa && !privateQA) || !publishableKey || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
    return null;
  }

  return {
    url,
    publishableKey,
    socialProviders: parseProviders(environment.providers),
  };
}

export function browserRedirectTo(pathname: string): string {
  return new URL(pathname, window.location.origin).toString();
}
