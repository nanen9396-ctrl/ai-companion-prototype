const { baseUrl } = require("../config");
const storage = require("./storage");

function request(path, options = {}) {
  const activation = storage.get(storage.keys.activation, null);
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "x-anonymous-id": storage.ensureAnonymousId(),
    ...(options.header || {}),
  };
  if (activation && activation.sessionToken) {
    headers.Authorization = `Bearer ${activation.sessionToken}`;
  }

  return new Promise((resolve, reject) => {
    wx.request({
      url: `${baseUrl}${path}`,
      method: options.method || "GET",
      data: options.data,
      header: headers,
      timeout: options.timeout || 45000,
      success(response) {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(response.data);
          return;
        }
        const error = new Error(response.data && response.data.error ? response.data.error : `HTTP ${response.statusCode}`);
        error.code = response.data && response.data.code ? response.data.code : "REQUEST_ERROR";
        error.statusCode = response.statusCode;
        reject(error);
      },
      fail(failure) {
        const detail = String(failure?.errMsg || "");
        const domainBlocked = /url not in domain list|domain list|合法域名/i.test(detail);
        const timedOut = /timeout/i.test(detail);
        const error = new Error(
          domainBlocked
            ? "请求域名未配置"
            : timedOut
              ? "连接超时，请稍后再试"
              : "网络暂时断开了，恢复后请再试一次。",
        );
        error.code = domainBlocked ? "DOMAIN_NOT_ALLOWED" : timedOut ? "NETWORK_TIMEOUT" : "NETWORK_ERROR";
        error.detail = detail;
        reject(error);
      },
    });
  });
}

module.exports = { request };
