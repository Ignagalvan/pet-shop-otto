/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.OTTO_RELEASE_CHECK === '1' ? '.next-release-check' : process.env.OTTO_INTEGRATED_REVIEW === '1' ? '.next-integrated' : '.next',
  devIndicators: false,
  experimental: {
    serverActions: {
      bodySizeLimit: '6mb',
    },
  },
  async redirects() {
    return [
      {
        source: '/cuenta/:path*',
        destination: '/productos',
        permanent: false,
      },
    ]
  },
  images: {
    ...(process.env.OTTO_INTEGRATED_REVIEW === '1' ? { dangerouslyAllowLocalIP: true } : {}),
    remotePatterns: [
      ...(process.env.OTTO_INTEGRATED_REVIEW === '1' ? [{ protocol: 'http', hostname: '127.0.0.1', port: '54321', pathname: '/storage/v1/object/public/product-images/**' }] : []),
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/product-images/**',
      },
    ],
  },
}

export default nextConfig
