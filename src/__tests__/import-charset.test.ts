import { expect, it } from "vitest";
import { pageHtml } from "../import/charset";

const page = (bytes: number[], contentType = "text/html") => ({ html: "", bytes, contentType });
const ascii = (text: string) => [...text].map(c => c.charCodeAt(0));

it("keeps text that is already decoded", () => {
  expect(pageHtml({ html: "<p>é</p>", bytes: null, contentType: "text/html; charset=shift_jis" })).toBe("<p>é</p>");
});
it("uses the charset of the response header", () => {
  expect(pageHtml(page([0x93, 0xfa, 0x96, 0x7b], 'text/html; Charset="Shift_JIS"'))).toBe("日本");
});
it("uses the page's own meta charset", () => {
  expect(pageHtml(page([...ascii('<meta charset="windows-1251">'), 0xcf]))).toBe('<meta charset="windows-1251">П');
  expect(pageHtml(page([...ascii('<meta http-equiv="Content-Type" content="text/html; charset=euc-kr">'), 0xc7, 0xd1]))).toContain("한");
});
it("falls back to windows-1252 for no charset or an unknown one", () => {
  expect(pageHtml(page([0x93, 0xe9, 0x94]))).toBe("“é”");
  expect(pageHtml(page([0xe9], "text/html; charset=nonsense"))).toBe("é");
});
