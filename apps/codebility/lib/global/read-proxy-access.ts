import { headers } from "next/headers";

import {
  decodeProxyAccess,
  PROXY_ACCESS_HEADER,
} from "@/lib/global/proxy-access";
import type { ProxyAccess } from "@/types/global/permissions";

export async function readProxyAccess(): Promise<ProxyAccess | undefined> {
  const requestHeaders = await headers();
  return decodeProxyAccess(requestHeaders.get(PROXY_ACCESS_HEADER));
}
