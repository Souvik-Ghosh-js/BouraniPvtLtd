/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  // Allows a verification build next to a running dev server (NEXT_DIST_DIR=.next-verify)
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: true,
  poweredByHeader: false,
};
export default nextConfig;
