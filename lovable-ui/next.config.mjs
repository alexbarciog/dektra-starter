import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
  // External packages that should not be bundled (kept as external for server-side)
  experimental: {
    serverComponentsExternalPackages: [
      '@anthropic-ai/sdk',
      '@octokit/rest',
      '@daytonaio/sdk',
    ],
    // Turbopack alias for client-side polyfills (for Daytona SDK)
    turbo: {
      resolveAlias: {
        // Add any needed aliases here if using Turbopack
      },
    },
  },
  
  // Webpack config to handle server-side modules correctly
  webpack: (config, { isServer }) => {
    if (!isServer) {
      // Client-side: Add node polyfills for Daytona SDK (following official documentation)
      try {
        const NodePolyfillPlugin = require('node-polyfill-webpack-plugin');
        config.plugins.push(new NodePolyfillPlugin());
      } catch (err) {
        // Plugin might not be installed, log but don't fail
        console.warn('[Next.js Config] NodePolyfillPlugin not available. Install with: npm install node-polyfill-webpack-plugin');
      }
    } else {
      // Server-side: Don't bundle these Node.js built-in modules
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
      };
      
      // Add lovable-ui node_modules to module resolution path
      // This allows agent code (outside Next.js app) to find packages
      const lovableUiNodeModules = path.resolve(__dirname, 'node_modules');
      const parentNodeModules = path.resolve(__dirname, '../node_modules');
      
      config.resolve.modules = [
        ...(config.resolve.modules || []),
        lovableUiNodeModules,
        parentNodeModules,
        'node_modules',
      ];
    }
    
    return config;
  },
};

export default nextConfig;