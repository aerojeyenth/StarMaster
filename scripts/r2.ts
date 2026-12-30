import { spawnSync } from "node:child_process";
import { S3Client } from "@aws-sdk/client-s3";

export const bucket = process.env.R2_BUCKET_NAME?.trim() || "starmaster-assets";

export function r2Client(): S3Client {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error("Set CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY");
  }
  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
}

export function runWrangler(args: string[]): { ok: boolean; output: string } {
  // Use the local CLI on npm's PATH; never install a missing CLI on the fly.
  const result = spawnSync("wrangler", args, {
    encoding: "utf8",
    stdio: ["inherit", "pipe", "pipe"],
  });
  if (result.error) throw result.error;
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");
  return { ok: result.status === 0, output };
}

export function corsRules(env: NodeJS.ProcessEnv = process.env) {
  const configured = [env.CDN_CORS_ORIGINS, env.APP_ORIGIN].filter((v) => v?.trim());
  const origins = new Set<string>();
  if (configured.length) {
    for (const part of configured.join(",").split(",")) {
      const origin = part.trim().replace(/\/+$/, "");
      if (!origin) continue;
      try {
        origins.add(new URL(origin).origin);
      } catch {
        origins.add(origin);
      }
    }
  } else {
    origins.add("https://starmaster.online");
    origins.add("https://www.starmaster.online");
    origins.add("https://starmaster.89.116.33.105.sslip.io");
  }
  for (const host of ["localhost", "127.0.0.1"]) {
    origins.add(`http://${host}:3000`);
    origins.add(`http://${host}:3344`);
  }
  return [
    {
      AllowedOrigins: [...origins],
      AllowedMethods: ["GET", "HEAD"],
      AllowedHeaders: ["*"],
      ExposeHeaders: ["ETag", "Content-Length", "Content-Type"],
      MaxAgeSeconds: 86_400,
    },
  ];
}

// Wrangler requires the R2 REST format, unlike the dashboard and S3 API.
export function wranglerCors(rules: ReturnType<typeof corsRules>) {
  return {
    rules: rules.map((rule) => ({
      allowed: {
        origins: rule.AllowedOrigins,
        methods: rule.AllowedMethods,
        headers: rule.AllowedHeaders,
      },
      exposeHeaders: rule.ExposeHeaders,
      maxAgeSeconds: rule.MaxAgeSeconds,
    })),
  };
}
