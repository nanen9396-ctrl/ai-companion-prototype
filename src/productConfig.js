const viteEnv = import.meta.env || {};

export const productConfig = {
  appName: viteEnv.VITE_APP_NAME || "乙",
  companionName: viteEnv.VITE_COMPANION_NAME || "南屿",
  modelDisclosure: viteEnv.VITE_MODEL_DISCLOSURE || "DeepSeek 生成式人工智能服务",
};
