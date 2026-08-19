import { describe, expect, it } from "vitest";
import { describeRouteError } from "./components/RouteErrorBoundary";

describe("route error recovery copy", () => {
  it("recognizes lazy route chunk failures", () => {
    expect(describeRouteError(new TypeError("Failed to fetch dynamically imported module"))).toEqual({
      title: "这一页暂时没有加载成功",
      detail: "页面资源可能刚完成更新，重新载入应用通常就能恢复。你的本地笔记和音乐文件不会因此改变。",
    });
  });

  it("uses a safe generic message for page runtime failures", () => {
    expect(describeRouteError(new Error("unexpected render failure"))).toEqual({
      title: "这一页遇到了一点问题",
      detail: "应用已保留侧栏和全局播放器。你可以返回首页，或重新载入后再试一次。",
    });
  });
});
