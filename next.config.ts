import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['mammoth', 'pdf-parse'],
  webpack: (config) => {
    // Keep Webpack's build cache in memory instead of serializing large strings
    // into the filesystem cache during production builds.
    config.cache = {
      type: 'memory',
    };

    return config;
  },
};

export default nextConfig;
