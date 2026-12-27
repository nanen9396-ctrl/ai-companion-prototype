const storage = require("./utils/storage");

App({
  onLaunch() {
    storage.ensureAnonymousId();
  },
  globalData: {
    companionName: "南屿",
  },
});
