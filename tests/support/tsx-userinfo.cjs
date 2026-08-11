const os = require("node:os");

if (process.platform === "win32" && typeof process.geteuid !== "function") {
  Object.defineProperty(process, "geteuid", {
    configurable: true,
    value: () => 0,
  });
}

const nativeUserInfo = os.userInfo;
os.userInfo = (...args) => {
  try {
    return nativeUserInfo(...args);
  } catch (error) {
    if (error && typeof error === "object" && error.code === "ERR_SYSTEM_ERROR") {
      return { uid: -1, gid: -1, username: process.env.USERNAME ?? "flow", homedir: process.env.USERPROFILE ?? process.cwd(), shell: null };
    }
    throw error;
  }
};
