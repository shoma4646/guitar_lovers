import { fetchVideoTitle } from "../fetchVideoTitle";

const ID = "abc123def45";
const originalFetch = global.fetch;
const mockFetch = jest.fn();

const respond = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch;
});

afterEach(() => {
  global.fetch = originalFetch;
  jest.useRealTimers();
});

it("動画のURLをエンコードして問い合わせ、前後の空白を除いた名前を返す", async () => {
  mockFetch.mockResolvedValue(respond({ title: " ブルースの弾き方 " }));

  await expect(fetchVideoTitle(ID)).resolves.toBe("ブルースの弾き方");

  const url = new URL(mockFetch.mock.calls[0][0]);
  expect(url.origin + url.pathname).toBe("https://www.youtube.com/oembed");
  expect(url.searchParams.get("url")).toBe(`https://www.youtube.com/watch?v=${ID}`);
});

it.each([
  ["非公開など、成功以外の応答", respond({}, false, 401)],
  ["名前の無い応答", respond({})],
  ["名前が空白だけの応答", respond({ title: "  " })],
])("%sなら失敗にする", async (_label, response) => {
  mockFetch.mockResolvedValue(response);
  await expect(fetchVideoTitle(ID)).rejects.toThrow();
});

it("オフラインなら失敗にする", async () => {
  mockFetch.mockRejectedValue(new TypeError("Network request failed"));
  await expect(fetchVideoTitle(ID)).rejects.toThrow("Network request failed");
});

it("応答が無いまま8秒たつと、通信を打ち切って失敗にする", async () => {
  jest.useFakeTimers();
  mockFetch.mockImplementation(
    (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("Aborted")))),
  );
  const result = expect(fetchVideoTitle(ID)).rejects.toThrow("Aborted");

  jest.advanceTimersByTime(8000);

  await result;
});
