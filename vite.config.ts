import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const buildVersion = process.env.GITHUB_SHA ?? new Date().toISOString();
const appVariant = process.env.GESTAO_APP_VARIANT === 'secondary' ? 'secondary' : 'primary';
const secondary = appVariant === 'secondary';
const appName = secondary ? 'Gestão Pessoal' : 'Gestão 3.0';
const shortName = secondary ? 'Gestão Pessoal' : 'Gestão';
const appId = secondary ? '/gestao-3-0-secondary' : '/gestao-3-0-cr';
const themeColor = secondary ? '#168568' : '#061b3a';
const icon = secondary ? '/gestao-secondary-icon-192.png' : '/gestao-icon-192.png';
const icon512 = secondary ? '/gestao-secondary-icon-512.png' : '/gestao-icon-512.png';

const personalBootMarkup = `<div id="root"><main id="gestao-startup" role="status" style="font-family:system-ui,sans-serif;max-width:440px;margin:12vh auto;padding:24px;color:#153c32;text-align:center"><h2>Gestão Pessoal</h2><p id="gestao-startup-message">Carregando aplicativo…</p><button id="gestao-startup-retry" type="button" hidden style="background:#087548;color:white;border:0;border-radius:8px;padding:12px 18px;cursor:pointer">Recarregar aplicação</button></main></div>
<script>
(function(){
 var build = ${JSON.stringify(buildVersion)};
 var startup = function(){return document.getElementById('gestao-startup');};
 var refresh = function(){var url=new URL(window.location.href);url.searchParams.set('_refresh',String(Date.now()));window.location.replace(url.toString());};
 var show = function(){if(!startup())return;document.getElementById('gestao-startup-message').textContent='Não foi possível carregar o aplicativo. Recarregue para buscar a versão atual.';document.getElementById('gestao-startup-retry').hidden=false;};
 document.getElementById('gestao-startup-retry').addEventListener('click',refresh);
 var recovering=false;
 var recover = function(){
  if(!startup()||recovering)return;
  recovering=true;show();
  try{
   var key='gestao-startup-recovery';
   var previous=JSON.parse(sessionStorage.getItem(key)||'null');
   if(previous&&previous.build===build&&Date.now()-previous.at<60000)return;
   sessionStorage.setItem(key,JSON.stringify({build:build,at:Date.now()}));
   refresh();
  }catch(e){show();}
 };
 window.addEventListener('error',function(event){
  if(!startup())return;
  var target=event.target;
  if(target&&target.tagName==='SCRIPT'&&target.src){recover();return;}
  if(event.error||event.message)show();
 },true);
 window.addEventListener('unhandledrejection',function(){if(startup())show();});
 window.setTimeout(function(){if(startup())show();},12000);
})();
</script>`;


export default defineConfig({
  define: {
    __BUILD_VERSION__: JSON.stringify(buildVersion),
    __GESTAO_APP_VARIANT__: JSON.stringify(appVariant),
  },
  plugins: [
    // Keep the personal app's most-used routes in the initial module graph.
    // The business build retains its original lazy loading behavior.
    {
      name: 'gestao-personal-eager-finance-routes',
      enforce: 'pre',
      transform(code, id) {
        if (!secondary || !id.replaceAll('\\\\','/').endsWith('/src/app/AppShell.tsx')) return;
        let transformed = code;
        for (const page of ['BanksPage', 'CardsPage']) {
          const lazyRoute = "const " + page + "=lazy(()=>import('../modules/finance/ui/" + page + "').then(m=>({default:m." + page + "})));";
          if (!transformed.includes(lazyRoute)) throw new Error('Personal eager route not found: ' + page);
          transformed = transformed.replace(lazyRoute, "import { " + page + " } from '../modules/finance/ui/" + page + "';");
        }
        return { code: transformed, map: null };
      },
    },
    react(),
    {
      name: 'gestao-app-variant',
      transformIndexHtml(html) {
        if (!secondary) return html;
        return html
          .replace('/manifest.webmanifest?v=4', '/manifest-secondary.webmanifest')
          // Android standalone: let the browser reserve system status/navigation bars.
          .replace('width=device-width, initial-scale=1.0, viewport-fit=cover', 'width=device-width, initial-scale=1.0, viewport-fit=auto')
          .replace('/gestao-app-icon.svg?v=4', '/gestao-secondary-icon.svg')
          .replace('/gestao-icon-192.png?v=4', '/gestao-secondary-icon-192.png')
          .replace('<title>Gestão 3.0</title>', '<title>Gestão Pessoal</title>')
          .replace('<div id="root"></div>', personalBootMarkup)
          .replace('content="black-translucent"', 'content="default"')
          .replace('content="#071426"', 'content="#168568"')
          .replace('content="Gestão"', 'content="Gestão Pessoal"');
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: buildVersion }) });
        // Emit the selected manifest under the standard URL for the deployed variant.
        this.emitFile({ type: 'asset', fileName: 'manifest-secondary.webmanifest', source: JSON.stringify({
          name: appName, short_name: shortName, description: secondary ? 'Gestão financeira pessoal compartilhada.' : 'Gestão financeira, RH e engenharia.',
          lang: 'pt-BR', id: appId, start_url: '/?source=pwa', scope: '/',
          display: 'standalone', background_color: themeColor, theme_color: themeColor,
          icons: [
            { src: icon, sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: icon512, sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: icon512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        }) });
      },
    },
  ],
  server: { port: 5173 },
});
