export default [{
  files: ["src/App.jsx", "src/chatRequest*.js", "shared/*.js", "api/chat.js", "tests/*.js"],
  languageOptions: {
    parserOptions: { ecmaFeatures: { jsx: true } },
    globals: Object.fromEntries([
      "console", "process", "window", "document", "localStorage", "sessionStorage", "crypto",
      "AbortController", "AbortSignal", "Response", "fetch", "URL", "URLSearchParams",
      "TextDecoder", "TextEncoder", "ReadableStream", "performance",
      "setTimeout", "clearTimeout", "setInterval", "clearInterval", "navigator",
    ].map((key) => [key, "readonly"])),
  },
  rules: {
    "no-undef": "error",
    "no-unused-vars": ["error", { varsIgnorePattern: "^[A-Z]", caughtErrors: "none" }],
    "no-unreachable": "error",
    "no-dupe-keys": "error",
    "no-constant-condition": "error",
    "no-unsafe-finally": "error",
  },
}];
