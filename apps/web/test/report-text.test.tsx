import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ReportText } from "../src/components/report-text";

test("report text formats Markdown and keeps normal line breaks", () => {
  const html = renderToStaticMarkup(<ReportText>{"**Works**\non Steam\n\n- First\n- Second\n\nhttps://example.com\n\n```\n%command%\n```"}</ReportText>);
  expect(html).toContain("<strong>Works</strong><br/>");
  expect(html).toContain("<ul>");
  expect(html).toContain('href="https://example.com"');
  expect(html).toContain("<pre><code>");
});

test("report text does not render unsafe markup, image requests, or javascript links", () => {
  const html = renderToStaticMarkup(<ReportText>{'<script>alert(1)</script> ![tracking](https://example.com/pixel) [bad](javascript:alert(1))'}</ReportText>);
  expect(html).not.toContain("<script");
  expect(html).not.toContain("<img");
  expect(html).not.toContain('href="javascript:');
});
