import {
  buildProtectedResourceOptionsResponse,
  buildProtectedResourceResponse,
} from "../route";

export const dynamic = "force-dynamic";

export function GET() {
  return buildProtectedResourceResponse();
}

export function OPTIONS() {
  return buildProtectedResourceOptionsResponse();
}
