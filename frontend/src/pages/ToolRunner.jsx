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
import PageFetcher from '../tools/PageFetcher.jsx';
import RegexTester from '../tools/RegexTester.jsx';
import TextDiff from '../tools/TextDiff.jsx';
import CronExplainer from '../tools/CronExplainer.jsx';
import CsvJson from '../tools/CsvJson.jsx';
import ContrastChecker from '../tools/ContrastChecker.jsx';
import TotpTool from '../tools/TotpTool.jsx';
import PasswordGen from '../tools/PasswordGen.jsx';
import StatusCodes from '../tools/StatusCodes.jsx';
import LogScanner from '../tools/LogScanner.jsx';
import { RedirectTracer, SecurityHeaders, SslCheck, SeoCheck, SitemapCheck, DnsPropagation } from '../tools/SiteChecks.jsx';
import SlugCase from '../tools/SlugCase.jsx';
import PaletteGen from '../tools/PaletteGen.jsx';
import MetaGen from '../tools/MetaGen.jsx';
import RobotsSitemapGen from '../tools/RobotsSitemapGen.jsx';
import DeployFiles from '../tools/DeployFiles.jsx';
import DeployAdvisor from '../tools/DeployAdvisor.jsx';
import TestData from '../tools/TestData.jsx';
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
  'robots-txt': WebsiteTool,
  'page-fetch': PageFetcher,
  'redirect-tracer': RedirectTracer,
  'security-headers': SecurityHeaders,
  'ssl-check': SslCheck,
  'regex-tester': RegexTester,
  'text-diff': TextDiff,
  'cron-explainer': CronExplainer,
  'csv-json': CsvJson,
  totp: TotpTool,
  'password-gen': PasswordGen,
  'status-codes': StatusCodes,
  'log-scanner': LogScanner,
  'contrast-checker': ContrastChecker,
  'seo-check': SeoCheck,
  'sitemap-check': SitemapCheck,
  'dns-propagation': DnsPropagation,
  'deploy-files': DeployFiles,
  'deploy-advisor': DeployAdvisor,
  'slug-case': SlugCase,
  palette: PaletteGen,
  'meta-gen': MetaGen,
  'robots-sitemap': RobotsSitemapGen,
  'test-data': TestData,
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
