import type { NextConfig } from "next";
import { execSync } from "node:child_process";

function resolveDeploymentId(): string | undefined {
  const raw =
    process.env.NEXT_DEPLOYMENT_ID ||
    process.env.DEPLOYMENT_VERSION ||
    process.env.GIT_COMMIT_SHA ||
    process.env.COMMIT_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA;

  const candidate = raw?.trim() || (() => {
    try {
      return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
        .toString()
        .trim();
    } catch {
      return "";
    }
  })();

  const sanitized = candidate.replace(/[^a-zA-Z0-9_-]/g, "");
  return sanitized || undefined;
}

const deploymentId = resolveDeploymentId();

function extractOriginHost(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim().replace(/^["']|["']$/g, "");
  if (!trimmed) return null;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withProto).host || null;
  } catch {
    return trimmed.replace(/^https?:\/\//i, "").replace(/\/+$/, "").split("/")[0] || null;
  }
}

const allowedServerActionOrigins = Array.from(
  new Set(
    [
      "office.triplesproduction.com",
      "*.triplesproduction.com",
      "localhost:3000",
      extractOriginHost(process.env.NEXT_PUBLIC_SITE_URL),
      extractOriginHost(process.env.NEXT_PUBLIC_APP_URL),
    ].filter((origin): origin is string => Boolean(origin))
  )
);

const nextConfig: NextConfig = {
  ...(deploymentId ? { deploymentId } : {}),
  experimental: {
    authInterrupts: true,
    turbopackPluginRuntimeStrategy: 'workerThreads',
    optimizePackageImports: ['lucide-react', 'recharts', 'date-fns', 'framer-motion', '@base-ui/react'],
    serverActions: {
      bodySizeLimit: '10mb',
      allowedOrigins: allowedServerActionOrigins,
    },
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow, noarchive, nosnippet, noimageindex',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
          },
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'off',
          },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Content-Type',
            value: 'application/javascript; charset=utf-8',
          },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600',
          },
        ],
      },
      {
        source: '/.well-known/assetlinks.json',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600',
          },
        ],
      },
      {
        source: '/downloads/TripleS_ERP.apk',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/vnd.android.package-archive',
          },
          {
            key: 'Content-Disposition',
            value: 'attachment; filename="TripleS_ERP.apk"',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
        ],
      },
      {
        source: '/((?!_next/static|_next/image|api|sw\\.js|manifest\\.webmanifest|\\.well-known|downloads|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|apk)$).*)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
        ],
      },
    ];
  },
  outputFileTracingIncludes: {
    '/notes': ['./scratch/personal_notes_store.json'],
    '/quick-tasks': ['./scratch/quick_tasks_store.json'],
    '/content-management': [
      './scratch/content_items_store.json',
      './scratch/content_types_store.json',
      './scratch/content_activities_store.json',
      './scratch/content_notifications_store.json',
      './scratch/content_files_store.json',
      './scratch/content_categories_store.json',
      './scratch/content_tags_store.json',
    ],
    '/payroll': ['./scratch/payroll_runs_store.json', './scratch/payroll_items_store.json', './scratch/payroll_deductions_store.json'],
    '/employees': ['./scratch/security_audit_logs_store.json'],
    '/employees/[id]': ['./scratch/security_audit_logs_store.json'],
    '/hr/onboarding/[id]': ['./scratch/security_audit_logs_store.json'],
    '/projects/[projectId]': ['./scratch/project_tickets_store.json', './scratch/ticket_notifications_store.json'],
    '/my-tickets': ['./scratch/project_tickets_store.json', './scratch/ticket_notifications_store.json'],
  },
  turbopack: {
    ignoreIssue: [
      {
        path: '**/lib/actions/**',
      },
      {
        path: /lib[\\/]actions[\\/]/,
      },
      {
        path: '**',
        title: /Dynamic filesystem access/,
      },
      {
        path: /.*/,
        title: /Dynamic filesystem access/,
      },
      {
        path: /.*/,
        description: /turbopackIgnore/,
      },
      {
        path: /.*/,
        description: /fs\.readFileSync/,
      },
    ],
  },
};

export default nextConfig;
