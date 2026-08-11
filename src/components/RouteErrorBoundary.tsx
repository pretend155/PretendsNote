import { Component, type ErrorInfo, type ReactNode } from "react";
import { BookHeart, House, RefreshCw, Sparkles, TriangleAlert } from "lucide-react";

const chunkFailurePatterns = [
  "failed to fetch dynamically imported module",
  "importing a module script failed",
  "error loading dynamically imported module",
  "chunkloaderror",
  "loading chunk",
];

export function describeRouteError(error: unknown) {
  const message = error instanceof Error ? error.message.toLocaleLowerCase() : String(error).toLocaleLowerCase();
  const chunkFailure = chunkFailurePatterns.some((pattern) => message.includes(pattern));
  return chunkFailure
    ? {
        title: "这一页暂时没有加载成功",
        detail: "页面资源可能刚完成更新，重新载入应用通常就能恢复。你的本地笔记和音乐文件不会因此改变。",
      }
    : {
        title: "这一页遇到了一点问题",
        detail: "应用已保留侧栏和全局播放器。你可以返回首页，或重新载入后再试一次。",
      };
}

type Props = { children: ReactNode };
type State = { error: unknown | null };

export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("Route rendering failed", error, info.componentStack);
  }

  private returnHome = () => {
    window.location.hash = "#/";
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    const copy = describeRouteError(this.state.error);
    return (
      <section className="route-error" role="alert" aria-live="assertive">
        <div className="route-error-illustration" aria-hidden="true">
          <BookHeart size={35} />
          <Sparkles size={17} />
          <TriangleAlert size={22} />
        </div>
        <p>PAGE RECOVERY</p>
        <h1>{copy.title}</h1>
        <span>{copy.detail}</span>
        <div className="route-error-actions">
          <button className="primary-button" type="button" onClick={() => window.location.reload()}>
            <RefreshCw size={16} />重新载入应用
          </button>
          <button className="secondary-button" type="button" onClick={this.returnHome}>
            <House size={16} />返回首页
          </button>
        </div>
      </section>
    );
  }
}
