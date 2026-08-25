function getApiBase() {
  return getApp().globalData.apiBase || wx.getStorageSync("apiBase") || "";
}

function request(path, options = {}) {
  const apiBase = getApiBase().replace(/\/$/, "");
  if (!apiBase) {
    return Promise.reject(new Error("请先在设置里填写后台地址"));
  }
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${apiBase}${path}`,
      method: options.method || "GET",
      data: options.data,
      header: {
        "Content-Type": "application/json",
        ...(options.header || {}),
      },
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else {
          reject(new Error((res.data && res.data.error) || `HTTP ${res.statusCode}`));
        }
      },
      fail(err) {
        reject(new Error(err.errMsg || "网络错误"));
      },
    });
  });
}

module.exports = { request, getApiBase };
