const os = require("node:os");

const originalUserInfo = os.userInfo.bind(os);

os.userInfo = (...args) => ({
  ...originalUserInfo(...args),
  username: "codex",
});
