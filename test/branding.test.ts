import {describe, expect, test} from 'vitest';
import {
  AepClient,
  MemoryTokenStore,
  type AepRequest,
  type AepResponse,
  type AepTransport,
  type EffectiveBranding,
} from '../src/index.js';

describe('AepClient branding endpoints', () => {
  test('calls public and admin branding routes with expected methods and auth', async () => {
    const calls: AepRequest[] = [];
    const transport: AepTransport = {
      async request<T>(_baseUrl: string, request: AepRequest): Promise<AepResponse<T>> {
        calls.push(request);
        if (request.path === '/aep/v1/public/branding') {
          const data: EffectiveBranding = {
            revision: 'sha256:abc',
            tier: 'co_brand',
            companyName: '星辰科技',
            productName: {zh: '星辰智脑', en: 'StarAI'},
            productShortName: {zh: '星辰', en: 'StarAI'},
            productSubtitle: {zh: '智能中枢', en: 'Intelligence Hub'},
            adminConsoleName: {zh: '星辰后台', en: 'StarAI Admin'},
            loginTitle: {zh: '登录星辰智脑', en: 'Sign in'},
            loginSubtitle: {zh: '工作台', en: 'Workspace'},
            ssoButtonLabel: {zh: '统一登录', en: 'SSO'},
            copyrightText: null,
            supportUrl: null,
            assets: {markLight: null, markDark: null, wordmarkLight: null, wordmarkDark: null, favicon: null},
            vendorAttribution: {visible: true, lockedByLicense: true, text: 'Powered by 知远'},
            extensions: {mobile: null},
          };
          return {status: 200, headers: new Headers(), data: data as T};
        }
        return {
          status: 200,
          headers: new Headers(),
          data: {
            capability: {
              tier: 'co_brand',
              enforced: true,
              status: 'enterprise-active',
              canCustomizeBranding: true,
              canHideVendorAttribution: false,
              licensedCustomerName: '星辰科技',
            },
            override: {},
            envDefaults: {},
            effective: {revision: 'sha256:abc'},
            updatedAt: null,
          } as T,
        };
      },
    };

    const store = new MemoryTokenStore();
    await store.set({
      accessToken: 'tok-1',
      refreshToken: 'ref-1',
      expiresAt: Date.now() + 60_000,
      deploymentId: 'dep-1',
    });
    const client = new AepClient({baseUrl: 'https://aep.example.test', tokenStore: store, transport});

    const pub = await client.getPublicBranding();
    expect(pub.tier).toBe('co_brand');
    expect(calls[0]?.headers?.Authorization).toBeUndefined();

    await client.getAdminBranding();
    await client.updateAdminBranding({productName: {zh: '星辰智脑'}});
    await client.resetAdminBranding({includeAssets: true});
    await client.deleteAdminBrandingAsset('mark-light');

    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /aep/v1/public/branding',
      'GET /aep/v1/admin/branding',
      'PATCH /aep/v1/admin/branding',
      'DELETE /aep/v1/admin/branding?includeAssets=true',
      'DELETE /aep/v1/admin/branding/assets/mark-light',
    ]);
  });
});
