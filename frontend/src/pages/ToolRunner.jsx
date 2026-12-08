import { useParams, Link } from 'react-router-dom';
import JsonFormatter from '../tools/JsonFormatter.jsx';
import JsonMinifier from '../tools/JsonMinifier.jsx';
import Base64Tool from '../tools/Base64Tool.jsx';
import UrlEncodeTool from '../tools/UrlEncodeTool.jsx';
import HtmlEscapeTool from '../tools/HtmlEscapeTool.jsx';
import HashTool from '../tools/HashTool.jsx';
import UuidTool from '../tools/UuidTool.jsx';
import TimestampTool from '../tools/TimestampTool.jsx';
import JwtDecodeTool from '../tools/JwtDecodeTool.jsx';
import WebsiteTool from '../tools/WebsiteTool.jsx';
import StateMessage from '../components/StateMessage.jsx';

const components = {
  'json-format': JsonFormatter,
  'json-minify': JsonMinifier,
  base64: Base64Tool,
  'url-encode': UrlEncodeTool,
  'html-escape': HtmlEscapeTool,
  hash: HashTool,
  uuid: UuidTool,
  timestamp: TimestampTool,
  'jwt-decode': JwtDecodeTool,
  'http-status': WebsiteTool,
  'dns-lookup': WebsiteTool,
  'headers-checker': WebsiteTool,
  'ssl-info': WebsiteTool,
  'robots-txt': WebsiteTool,
};

export default function ToolRunner() {
  const { id } = useParams();
  const Comp = components[id];

  if (!Comp) {
    return (
      <div>
        <Link to="/tools">← Back</Link>
        <StateMessage title="Tool not found" message={`No tool with id "${id}"`} />
      </div>
    );
  }

  return (
    <div>
      <Link to="/tools" style={{ display: 'inline-block', marginBottom: 16 }}>
        ← Back to tools
      </Link>
      <Comp toolId={id} />
    </div>
  );
}
