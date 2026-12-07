import Markdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";

export function ReportText({ children, className = "" }: { children: string; className?: string }) {
  return (
    <div className={`min-w-0 break-words leading-relaxed [&_p+p]:mt-3 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_li+li]:mt-1 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&_code]:break-words [&_code]:font-mono [&_code]:text-sm [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_h1]:mt-3 [&_h1]:font-semibold [&_h2]:mt-3 [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:font-semibold [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 ${className}`}>
      <Markdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        skipHtml
        disallowedElements={["img"]}
        unwrapDisallowed
        components={{ a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" /> }}
      >{children}</Markdown>
    </div>
  );
}
