import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { allocateHeadingId } from "../../utils/markdownToc";

function extractNodeText(node) {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractNodeText).join("");
  }
  if (node && typeof node === "object" && node.props?.children !== undefined) {
    return extractNodeText(node.props.children);
  }
  return "";
}

export function MarkdownRenderer({ content, className = "" }) {
  const slugCounts = new Map();

  const renderHeading = (Tag) =>
    function Heading({ node, children, className: headingClass = "", ...props }) {
      const id = allocateHeadingId(extractNodeText(children), slugCounts);
      return (
        <Tag id={id} className={`scroll-mt-lg ${headingClass}`.trim()} {...props}>
          {children}
        </Tag>
      );
    };

  return (
    <div className={`autowiki-prose min-w-0 w-full max-w-full ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: renderHeading("h1"),
          h2: renderHeading("h2"),
          h3: renderHeading("h3"),
          h4: renderHeading("h4"),
          table: ({ node, children, ...props }) => (
            <div className="max-w-full overflow-x-auto mb-md">
              <table {...props}>{children}</table>
            </div>
          ),
          a: ({ node, href = "", children, ...props }) => {
            const isExternal = /^https?:\/\//i.test(href);
            return (
              <a
                href={href}
                {...(isExternal
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                {...props}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content || ""}
      </ReactMarkdown>
    </div>
  );
}
