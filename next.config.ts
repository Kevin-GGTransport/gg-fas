import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // 避免多 lockfile 场景下上级目录 node_modules 混入（跟随 ERP 惯例）
  outputFileTracingRoot: path.join(process.cwd()),
  // 禁用 X-Powered-By 响应头
  poweredByHeader: false,
};

export default nextConfig;
