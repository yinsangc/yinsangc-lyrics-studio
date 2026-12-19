/**
 * Pluggable NLE Exporter Adapter Registry (KLNleRegistry)
 * Makes integrating new video editors (Premiere Pro, DaVinci Resolve, CapCut, AE, etc.)
 * as simple as registering one adapter object without modifying core studio code.
 */
(function (global) {
  'use strict';

  const adapters = new Map();
  let activeId = 'jianying';

  function register(adapter) {
    if (!adapter || !adapter.id || !adapter.name) {
      throw new Error('NLE adapter requires { id, name }');
    }
    adapters.set(String(adapter.id), {
      id: String(adapter.id),
      name: String(adapter.name),
      shortName: String(adapter.shortName || adapter.name),
      version: String(adapter.version || ''),
      capabilities: Object.assign({
        draftExport: false,
        incrementalReplace: false,
        splitTracks: false,
        clipPackageExport: true
      }, adapter.capabilities || {}),
      buildPackage: adapter.buildPackage || null,
      exportClipBundle: adapter.exportClipBundle || null
    });
    return adapters.get(String(adapter.id));
  }

  function get(id) {
    return adapters.get(String(id || activeId)) || null;
  }

  function list() {
    return [...adapters.values()];
  }

  function setActive(id) {
    if (adapters.has(String(id))) {
      activeId = String(id);
      return true;
    }
    return false;
  }

  function getActive() {
    return get(activeId) || list()[0] || null;
  }

  // Register built-in Jianying Pro 12.0.0 adapter seamlessly wrapping window.KLJianying
  register({
    id: 'jianying',
    name: '剪映专业版 12.0.0 (Jianying Pro)',
    shortName: '剪映',
    version: '12.0.0',
    capabilities: {
      draftExport: true,
      incrementalReplace: true,
      splitTracks: true,
      clipPackageExport: true
    },
    buildPackage(plan, opts) {
      if (!global.KLJianying || typeof global.KLJianying.generateDraftPackage !== 'function') {
        throw new Error('KLJianying module not loaded');
      }
      return global.KLJianying.generateDraftPackage(plan, opts);
    }
  });

  // Register built-in Universal Alpha Clip Folder adapter (works directly in Premiere / AE / DaVinci / FCP!)
  register({
    id: 'universal_clips',
    name: '通用透明素材包 (PR / AE / 达芬奇 / 剪映通用)',
    shortName: '通用素材',
    version: '1.0',
    capabilities: {
      draftExport: false,
      incrementalReplace: false,
      splitTracks: true,
      clipPackageExport: true
    }
  });

  global.KLNleRegistry = {
    register,
    get,
    list,
    setActive,
    getActive
  };
})(window);
