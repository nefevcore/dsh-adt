/**
 * @nefevcore/abap-adt-workbench — browser half.
 *
 * A VSCode-like virtual workspace rendered as a **right-sidebar tab** and
 * entered from a session header action or the right sidebar's "开始" guide:
 *
 *   activity bar | Workbench side bar | editor tabs
 *
 * The right sidebar's native tab strip owns close/drag/split/fullscreen, and
 * the tab is session-scoped, so one session's Workbench never leaks into
 * another. Inside the tab the activity bar and the Workbench's own side bar
 * are always present; the side bar uses a clamped width and can be collapsed
 * (its header or the activity bar's bottom toggle), leaving the editor the
 * full pane width. There is no top-right button strip and no drawer.
 *
 * Source previews are read-only system code; every `adt_*` edit produces a
 * change record on the Host and opens as a unified or side-by-side diff. All
 * data comes from `POST /api/abap-workbench` on the authenticated Connection
 * channel; this module never talks to SAP directly.
 */
window.__ModuleLoader__.load({
  id: '@nefevcore/abap-adt-workbench',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'abapWorkbench';
    const API = '/api/abap-workbench';
    const runtime = { ctx: null };

    // ------------------------------------------------------------------ i18n

    const DICT = {
      en: {
        'open.label': 'Workbench',
        'open.title': 'Open the ABAP Workbench for this session',
        title: 'ABAP Workbench',
        subtitle: 'System source · adt_* changes',
        'activity.changes': 'Changes',
        'activity.reads': 'Reads',
        'activity.explorer': 'Explorer',
        'activity.search': 'Search',
        'side.changes': 'Session changes',
        'side.reads': 'Session reads',
        'side.explorer': 'ABAP explorer',
        'side.recent': 'Recent',
        'side.search': 'Search',
        'side.package': 'Package',
        'side.tree': 'Tree',
        'tree.packages': 'packages',
        'tree.addPlaceholder': '$TMP or ZPACK_DEMO',
        'tree.add': 'Add',
        'tree.refresh': 'Reload packages',
        'tree.empty': 'The backend returned no package directory; add a package name above.',
        'tree.loading': 'Loading package…',
        'tree.emptyPackage': 'No direct objects in this package.',
        'tree.objects': '{count} objects',
        'tree.favourites': 'favourites',
        'tree.favouritesEmpty': 'Star a package or object to pin it here.',
        'tree.star': 'Add to favourites',
        'tree.unstar': 'Remove from favourites',
        'tree.typeFilter': 'Object type',
        'tree.capHint': 'ADT may cap a result set; narrow by type for large packages.',
        'tree.truncated': 'ADT returned {count} objects (limit {limit}); narrow by type.',
        'tree.hostStale': 'Package discovery needs the updated Host; restart DSH. You can add a package by name meanwhile.',
        'side.filter': 'Filter changes',
        'reads.filter': 'Filter reads',
        'reads.empty.title': 'No objects read yet',
        'reads.empty.body': 'Objects the agent opens with adt_object_read appear here.',
        'side.destination': 'Destination',
        'side.refresh': 'Refresh the workbench',
        'side.collapse': 'Hide the workbench sidebar',
        'side.expand': 'Show the workbench sidebar',
        'search.placeholder': 'Object name, e.g. ZCL_DEMO',
        'search.run': 'Search',
        'search.empty': 'Search the system for classes, programs, CDS views, interfaces…',
        'search.noResults': 'No objects matched this search.',
        'package.placeholder': 'Package name, e.g. ZPACK_DEMO',
        'package.run': 'List',
        'package.empty': 'List the direct members of a package.',
        'recent.empty': 'Objects read in this session will appear here.',
        'changes.empty.title': 'No adt_* changes yet',
        'changes.empty.body': 'When the agent edits, writes or deletes an ABAP object with adt_* tools, the before/after diff lands here.',
        'welcome.title': 'ABAP Workbench',
        'welcome.subtitle': 'A virtual workspace over the SAP system: preview source and review every adt_* edit.',
        'welcome.changes': 'Review {count} change(s)',
        'welcome.explore': 'Browse system objects',
        'welcome.recent': 'Open the last read',
        'welcome.hint': 'Tip: edits stream in automatically while you work in the conversation.',
        'welcome.noChanges': 'No changes in this session yet',
        'editor.readOnly': 'System source · read-only',
        'editor.totalLines': '{count} lines',
        'editor.loading': 'Reading the system object…',
        'editor.compare': 'Compare active',
        'editor.compareTitle': 'Diff the saved source against the last activated version',
        'editor.copy': 'Copy',
        'editor.copied': 'Copied to the clipboard',
        'editor.refresh': 'Reload',
        'diff.loading': 'Loading the diff…',
        'diff.modified': 'Modified',
        'diff.created': 'Created',
        'diff.deleted': 'Deleted',
        'diff.before': 'Before',
        'diff.after': 'After',
        'diff.active': 'Active',
        'diff.saved': 'Saved',
        'diff.unified': 'Unified',
        'diff.side': 'Side by side',
        'diff.empty': 'No textual difference.',
        'diff.truncated': 'The diff was clipped because the object is very large.',
        'diff.tool': '{tool} · {time}',
        'diff.transport': 'Transport {number}',
        'diff.activated': 'activated',
        'diff.persisted': 'persisted',
        'diff.notPersisted': 'NOT persisted',
        'status.connected': 'Connected',
        'status.offline': 'No ABAP session',
        'status.tabs': '{count} tab(s)',
        'status.filter': 'Filter…',
        'status.lines': '{count} lines',
        'status.demo': 'demo',
        'status.bridge': 'RFC bridge',
        'empty.noSession': 'No ABAP session is attached to the Workbench yet.',
        'empty.noSessionBody': 'Create a session with the ABAP Development preset and let the agent call an adt_* tool once; then reopen this Workbench.',
        'empty.route': 'The Workbench backend route is unavailable in this DSH build.',
        'empty.routeBody': 'Install the ABAP Workbench bundle and reload the page.',
        'empty.destinations': 'No ABAP destination is configured.',
        'empty.destinationsBody': 'Add one with adt_create_destination or a workspace .dsh-abap-adt/destinations.yaml.',
        'error.retry': 'Retry',
        'error.title': 'Something went wrong',
        'time.now': 'just now',
        'time.minutes': '{count}m ago',
        'time.hours': '{count}h ago',
        'close': 'Close the Workbench',
        'exit': 'Exit',
        'refresh': 'Refresh',
        'loading': 'Loading…',
        'tab.untitled': 'Untitled',
        'type.source': 'source',
        'type.diff': 'diff',
        'copy.diff': 'Copy diff',
        'tool.unknown': 'adt tool',
      },
      zh: {
        'open.label': '工作台',
        'open.title': '打开当前会话的 ABAP 工作台',
        title: 'ABAP 工作台',
        subtitle: '系统代码 · adt_* 变更',
        'activity.changes': '变更',
        'activity.reads': '阅读',
        'activity.explorer': '资源管理器',
        'activity.search': '搜索',
        'side.changes': '会话变更',
        'side.reads': '会话阅读',
        'side.explorer': 'ABAP 资源管理器',
        'side.recent': '最近',
        'side.search': '搜索',
        'side.package': '包',
        'side.tree': '树',
        'tree.packages': 'packages',
        'tree.addPlaceholder': '$TMP 或 ZPACK_DEMO',
        'tree.add': '添加',
        'tree.refresh': '重新加载包',
        'tree.empty': '后端没有返回包目录；在上方输入包名添加。',
        'tree.loading': '正在加载包…',
        'tree.emptyPackage': '这个包没有直接对象。',
        'tree.objects': '{count} 个对象',
        'tree.favourites': '收藏',
        'tree.favouritesEmpty': '给包或对象加星标后会固定在这里。',
        'tree.star': '加入收藏',
        'tree.unstar': '取消收藏',
        'tree.typeFilter': '对象类型',
        'tree.capHint': 'ADT 单次结果可能截断；大包可按类型收窄。',
        'tree.truncated': 'ADT 返回了 {count} 个对象（上限 {limit}）；可按类型收窄。',
        'tree.hostStale': '包自动发现需要更新后的 Host；请重启 DSH。也可以先手动输入包名。',
        'side.filter': '筛选变更',
        'reads.filter': '筛选阅读',
        'reads.empty.title': '还没有阅读对象',
        'reads.empty.body': '代理用 adt_object_read 读取对象后，会出现在这里。',
        'side.destination': '目的地',
        'side.refresh': '刷新工作台',
        'side.collapse': '收起工作台侧边栏',
        'side.expand': '展开工作台侧边栏',
        'search.placeholder': '对象名，如 ZCL_DEMO',
        'search.run': '搜索',
        'search.empty': '在系统中搜索类、程序、CDS 视图、接口…',
        'search.noResults': '没有匹配的对象。',
        'package.placeholder': '包名，如 ZPACK_DEMO',
        'package.run': '列出',
        'package.empty': '列出某个包的直接成员。',
        'recent.empty': '本会话读取过的对象会出现在这里。',
        'changes.empty.title': '还没有 adt_* 变更',
        'changes.empty.body': '当代理用 adt_* 工具编辑、写入或删除 ABAP 对象后，修改前后的 diff 会出现在这里。',
        'welcome.title': 'ABAP 工作台',
        'welcome.subtitle': '面向 SAP 系统的虚拟工作区：预览系统代码，审阅每一次 adt_* 编辑。',
        'welcome.changes': '查看 {count} 条变更',
        'welcome.explore': '浏览系统对象',
        'welcome.recent': '打开最近读取',
        'welcome.hint': '提示：你在会话里继续工作时，变更会自动出现在这里。',
        'welcome.noChanges': '本会话还没有变更',
        'editor.readOnly': '系统代码 · 只读',
        'editor.totalLines': '{count} 行',
        'editor.loading': '正在读取系统对象…',
        'editor.compare': '对比 Active',
        'editor.compareTitle': '比较已保存代码与最后一次激活的版本',
        'editor.copy': '复制',
        'editor.copied': '已复制到剪贴板',
        'editor.refresh': '重新加载',
        'diff.loading': '正在加载 diff…',
        'diff.modified': '修改',
        'diff.created': '新增',
        'diff.deleted': '删除',
        'diff.before': '修改前',
        'diff.after': '修改后',
        'diff.active': 'Active',
        'diff.saved': 'Saved',
        'diff.unified': '统一',
        'diff.side': '并排',
        'diff.empty': '没有文本差异。',
        'diff.truncated': '对象过大，diff 已截断。',
        'diff.tool': '{tool} · {time}',
        'diff.transport': '传输请求 {number}',
        'diff.activated': '已激活',
        'diff.persisted': '已持久化',
        'diff.notPersisted': '未持久化',
        'status.connected': '已连接',
        'status.offline': '无 ABAP 会话',
        'status.tabs': '{count} 个标签',
        'status.filter': '筛选…',
        'status.lines': '{count} 行',
        'status.demo': '演示',
        'status.bridge': 'RFC 桥',
        'empty.noSession': '工作台还没有关联到 ABAP 会话。',
        'empty.noSessionBody': '请用「ABAP Development」预设创建会话，并让代理调用一次 adt_* 工具，然后重新打开工作台。',
        'empty.route': '当前 DSH 构建中没有工作台后端路由。',
        'empty.routeBody': '请安装 ABAP Workbench bundle 后刷新页面。',
        'empty.destinations': '还没有配置 ABAP 目的地。',
        'empty.destinationsBody': '用 adt_create_destination 添加，或写入工作区的 .dsh-abap-adt/destinations.yaml。',
        'error.retry': '重试',
        'error.title': '出错了',
        'time.now': '刚刚',
        'time.minutes': '{count} 分钟前',
        'time.hours': '{count} 小时前',
        close: '关闭工作台',
        exit: '退出',
        refresh: '刷新',
        loading: '加载中…',
        'tab.untitled': '未命名',
        'type.source': '源码',
        'type.diff': '差异',
        'copy.diff': '复制 diff',
        'tool.unknown': 'adt 工具',
      },
    };

    // ------------------------------------------------------------------ store

    const EMPTY_SEARCH = { query: '', status: 'idle', results: [], note: '', error: null };
    const EMPTY_PACKAGE = { name: '', status: 'idle', objects: [], note: '', error: null };

    /** Object category → explorer folder label (lowercase, VSCode-tree style). */
    const TYPE_FOLDER_LABELS = {
      PROG: 'program',
      REPT: 'program',
      CLAS: 'class',
      INTF: 'interface',
      FUGR: 'function group',
      FUNC: 'function module',
      FM: 'function module',
      DDLS: 'CDS',
      DDLX: 'metadata extension',
      DCLS: 'access control',
      BDEF: 'behavior definition',
      SRVD: 'service definition',
      TABL: 'table',
      STRU: 'structure',
      DOMA: 'domain',
      DTEL: 'data element',
      TTYP: 'table type',
      MSAG: 'message class',
      VIEW: 'view',
      SHLP: 'search help',
      ENQU: 'lock object',
      DEVC: 'package',
    };
    const TYPE_FOLDER_ORDER = [
      'program',
      'class',
      'interface',
      'function group',
      'function module',
      'CDS',
      'metadata extension',
      'access control',
      'behavior definition',
      'service definition',
      'table',
      'structure',
      'domain',
      'data element',
      'table type',
      'message class',
      'view',
      'search help',
      'lock object',
      'package',
      'other',
    ];
    const TREE_TYPE_FILTERS = [
      ['', 'all'],
      ['PROG/P', 'program'],
      ['CLAS/OC', 'class'],
      ['INTF/OI', 'interface'],
      ['FUGR/F', 'function group'],
      ['DDLS/DF', 'CDS'],
      ['DDLX/EX', 'metadata extension'],
      ['DCLS/DL', 'access control'],
      ['BDEF/BDO', 'behavior definition'],
      ['SRVD/SRV', 'service definition'],
      ['TABL/DT', 'table'],
      ['STRU/DT', 'structure'],
      ['DOMA/DT', 'domain'],
      ['DTEL/DT', 'data element'],
      ['TTYP/DT', 'table type'],
      ['MSAG/N', 'message class'],
    ];

    let state = {
      open: false,
      sessionId: null,
      sessionTitle: '',
      view: 'changes', // changes | reads | explorer
      explorerTab: 'tree', // tree | search
      sidebarCollapsed: false,
      destination: null,
      status: 'idle', // idle | loading | ready | error
      error: null,
      bootstrap: null,
      packages: { status: 'idle', items: [], note: '', error: null },
      treeQuery: '',
      treeTypeFilter: '',
      manualPackages: [],
      rootExpanded: true,
      expandedPackages: [],
      expandedTypes: [],
      packageData: {},
      favourites: { packages: [], objects: [] },
      favouritesDestination: null,
      favouritesExpanded: true,
      tabs: [],
      activeTabId: null,
      filter: '',
      readFilter: '',
      search: EMPTY_SEARCH,
      pkg: EMPTY_PACKAGE,
      toast: null,
      lastRefresh: 0,
    };

    const listeners = new Set();
    function subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
    function emit() {
      for (const listener of [...listeners]) listener();
    }
    function setState(patch) {
      state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
      emit();
    }
    function useWorkbench() {
      return React.useSyncExternalStore(subscribe, () => state, () => state);
    }

    // -------------------------------------------------------------------- api

    async function api(action, payload) {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...(payload || {}) }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json();
      if (!body || body.ok !== true) throw new Error((body && body.error) || 'request failed');
      return body.data;
    }

    // --------------------------------------------------------------- actions

    let toastTimer = null;
    function toast(message, kind = 'info') {
      setState({ toast: { message, kind, id: Date.now() } });
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setState({ toast: null }), 3400);
    }

    function pickDestination(current, destinations) {
      if (current && destinations.some((entry) => entry.name === current)) return current;
      return destinations[0] ? destinations[0].name : null;
    }

    async function refresh(silent) {
      const sessionId = state.sessionId;
      if (!sessionId) return;
      if (!silent) setState({ status: 'loading', error: null });
      try {
        const data = await api('bootstrap', { sessionId });
        const destination = pickDestination(state.destination, data.destinations || []);
        setState({
          bootstrap: data,
          status: 'ready',
          error: null,
          destination,
          lastRefresh: Date.now(),
        });
        if (!silent && state.tabs.length === 0) {
          const changes = (data.changes || []).length;
          const reads = (data.reads || []).length;
          setState({ view: changes > 0 ? 'changes' : reads > 0 ? 'reads' : 'explorer' });
        }
      } catch (error) {
        setState({
          status: state.bootstrap ? 'ready' : 'error',
          error: messageOf(error),
        });
      }
    }

    function open(sessionId, sessionTitle) {
      setState({
        open: true,
        sessionId,
        sessionTitle: sessionTitle || state.sessionTitle || '',
        view: 'changes',
        explorerTab: 'tree',
        sidebarCollapsed: false,
        destination: null,
        status: 'loading',
        error: null,
        bootstrap: null,
        packages: { status: 'idle', items: [], note: '', error: null },
        treeQuery: '',
        treeTypeFilter: '',
        manualPackages: [],
        rootExpanded: true,
        expandedPackages: [],
        expandedTypes: [],
        packageData: {},
        favourites: { packages: [], objects: [] },
        favouritesDestination: null,
        favouritesExpanded: true,
        tabs: [],
        activeTabId: null,
        filter: '',
        readFilter: '',
        search: { ...EMPTY_SEARCH },
        pkg: { ...EMPTY_PACKAGE },
        toast: null,
        lastRefresh: 0,
      });
      void refresh(false);
    }

    /**
     * The right-sidebar tab body calls this on mount. Re-attaching the same
     * session (tab hidden then shown again) keeps its tabs and only refreshes;
     * a different session starts from a clean ledger.
     */
    function attach(sessionId) {
      if (!sessionId) return;
      if (state.sessionId === sessionId && state.open) {
        void refresh(true);
        return;
      }
      open(sessionId, '');
    }

    function setView(view) {
      setState({ view, sidebarCollapsed: false });
    }
    function setExplorerTab(explorerTab) {
      setState({ view: 'explorer', explorerTab, sidebarCollapsed: false });
    }
    function setSidebarCollapsed(sidebarCollapsed) {
      setState({ sidebarCollapsed });
    }
    function setDestination(destination) {
      setState({
        destination,
        search: { ...EMPTY_SEARCH, query: state.search.query },
        pkg: { ...EMPTY_PACKAGE, name: state.pkg.name },
        packages: { status: 'idle', items: [], note: '', error: null },
        treeQuery: '',
        treeTypeFilter: '',
        manualPackages: [],
        expandedPackages: [],
        expandedTypes: [],
        packageData: {},
        favourites: { packages: [], objects: [] },
        favouritesDestination: null,
        favouritesExpanded: true,
      });
    }
    function setFilter(filter) {
      setState({ filter });
    }
    function setReadFilter(readFilter) {
      setState({ readFilter });
    }
    function setSearchQuery(query) {
      setState((current) => ({ search: { ...current.search, query } }));
    }
    function setPackageName(name) {
      setState((current) => ({ pkg: { ...current.pkg, name } }));
    }

    function patchTab(id, patch) {
      setState((current) => ({
        tabs: current.tabs.map((tab) => (tab.id === id ? { ...tab, ...patch } : tab)),
      }));
    }
    function selectTab(id) {
      setState({ activeTabId: id });
    }
    function closeTab(id) {
      setState((current) => {
        const index = current.tabs.findIndex((tab) => tab.id === id);
        if (index < 0) return {};
        const tabs = current.tabs.filter((tab) => tab.id !== id);
        let activeTabId = current.activeTabId;
        if (activeTabId === id) {
          const neighbour = tabs[index] || tabs[index - 1];
          activeTabId = neighbour ? neighbour.id : null;
        }
        return { tabs, activeTabId };
      });
    }

    function openSource(object) {
      const destination = object.destination || state.destination;
      const id = `src:${destination || ''}:${object.uri || `${object.type || ''}/${object.name}`}`;
      if (state.tabs.some((tab) => tab.id === id)) {
        selectTab(id);
        return;
      }
      const tab = {
        id,
        kind: 'source',
        title: object.name,
        type: object.type,
        obj: { ...object, destination },
        status: 'loading',
        source: '',
        error: null,
      };
      setState((current) => ({ tabs: [...current.tabs, tab], activeTabId: id }));
      void (async () => {
        try {
          const data = await api('read', {
            sessionId: state.sessionId,
            destination,
            ...(object.uri ? { objectUri: object.uri } : {}),
            ...(object.type ? { type: object.type } : {}),
            ...(object.name ? { name: object.name } : {}),
          });
          patchTab(id, {
            status: 'ready',
            source: data.source,
            totalLines: data.totalLines,
            uri: data.uri,
            type: data.type,
            description: data.description,
            fetchedAt: Date.now(),
          });
        } catch (error) {
          patchTab(id, { status: 'error', error: messageOf(error) });
        }
      })();
    }

    function openChange(change) {
      const id = `diff:${change.id}`;
      if (state.tabs.some((tab) => tab.id === id)) {
        selectTab(id);
        return;
      }
      const tab = {
        id,
        kind: 'diff',
        title: change.name,
        type: change.type,
        changeId: change.id,
        obj: {
          destination: change.destination || state.destination,
          uri: change.uri,
          type: change.type,
          name: change.name,
        },
        status: 'loading',
        error: null,
      };
      setState((current) => ({ tabs: [...current.tabs, tab], activeTabId: id }));
      void (async () => {
        try {
          const data = await api('change', { sessionId: state.sessionId, id: change.id });
          const record = data.change;
          patchTab(id, {
            status: 'ready',
            change: record,
            diff: {
              before: record.before,
              after: record.after,
              unified: record.unified,
              added: record.added,
              removed: record.removed,
              labels: { before: 'before', after: 'after' },
              note: record.note,
            },
            fetchedAt: Date.now(),
          });
        } catch (error) {
          patchTab(id, { status: 'error', error: messageOf(error) });
        }
      })();
    }

    function openAccessDiff(object) {
      const destination = object.destination || state.destination;
      const id = `active:${destination || ''}:${object.uri || `${object.type || ''}/${object.name}`}`;
      if (state.tabs.some((tab) => tab.id === id)) {
        selectTab(id);
        return;
      }
      const tab = {
        id,
        kind: 'diff',
        title: `${object.name} · Active ↔ Saved`,
        type: object.type,
        obj: { ...object, destination },
        status: 'loading',
        error: null,
        activeDiff: true,
      };
      setState((current) => ({ tabs: [...current.tabs, tab], activeTabId: id }));
      void (async () => {
        try {
          const data = await api('diffActive', {
            sessionId: state.sessionId,
            destination,
            ...(object.uri ? { objectUri: object.uri } : {}),
            ...(object.type ? { type: object.type } : {}),
            ...(object.name ? { name: object.name } : {}),
          });
          patchTab(id, {
            status: 'ready',
            diff: {
              before: data.before,
              after: data.after,
              unified: data.unified,
              added: data.added,
              removed: data.removed,
              labels: data.labels || { before: 'Active', after: 'Saved' },
              note: data.note,
            },
            fetchedAt: Date.now(),
          });
        } catch (error) {
          patchTab(id, { status: 'error', error: messageOf(error) });
        }
      })();
    }

    function refreshTab(tab) {
      if (tab.status === 'loading') return;
      patchTab(tab.id, { status: 'loading', error: null });
      if (tab.kind === 'source') {
        void (async () => {
          try {
            const data = await api('read', {
              sessionId: state.sessionId,
              destination: tab.obj.destination,
              ...(tab.obj.uri ? { objectUri: tab.obj.uri } : {}),
              ...(tab.obj.type ? { type: tab.obj.type } : {}),
              ...(tab.obj.name ? { name: tab.obj.name } : {}),
            });
            patchTab(tab.id, {
              status: 'ready',
              source: data.source,
              totalLines: data.totalLines,
              uri: data.uri,
              description: data.description,
              fetchedAt: Date.now(),
            });
          } catch (error) {
            patchTab(tab.id, { status: 'error', error: messageOf(error) });
          }
        })();
        return;
      }
      if (tab.activeDiff) {
        void (async () => {
          try {
            const data = await api('diffActive', {
              sessionId: state.sessionId,
              destination: tab.obj.destination,
              ...(tab.obj.uri ? { objectUri: tab.obj.uri } : {}),
              ...(tab.obj.type ? { type: tab.obj.type } : {}),
              ...(tab.obj.name ? { name: tab.obj.name } : {}),
            });
            patchTab(tab.id, {
              status: 'ready',
              diff: {
                before: data.before,
                after: data.after,
                unified: data.unified,
                added: data.added,
                removed: data.removed,
                labels: data.labels || { before: 'Active', after: 'Saved' },
                note: data.note,
              },
              fetchedAt: Date.now(),
            });
          } catch (error) {
            patchTab(tab.id, { status: 'error', error: messageOf(error) });
          }
        })();
        return;
      }
      if (tab.changeId) {
        void (async () => {
          try {
            const data = await api('change', { sessionId: state.sessionId, id: tab.changeId });
            const record = data.change;
            patchTab(tab.id, {
              status: 'ready',
              change: record,
              diff: {
                before: record.before,
                after: record.after,
                unified: record.unified,
                added: record.added,
                removed: record.removed,
                labels: { before: 'before', after: 'after' },
                note: record.note,
              },
              fetchedAt: Date.now(),
            });
          } catch (error) {
            patchTab(tab.id, { status: 'error', error: messageOf(error) });
          }
        })();
      }
    }

    async function runSearch() {
      const query = state.search.query.trim();
      if (!query) return;
      setState((current) => ({ search: { ...current.search, status: 'loading', error: null } }));
      try {
        const data = await api('search', {
          sessionId: state.sessionId,
          destination: state.destination,
          query,
          maxResults: 80,
        });
        setState((current) => ({
          search: {
            ...current.search,
            status: 'ready',
            results: data.objects || [],
            note: data.note || '',
            error: null,
          },
        }));
      } catch (error) {
        setState((current) => ({
          search: { ...current.search, status: 'error', error: messageOf(error) },
        }));
      }
    }

    async function runPackage() {
      const packageName = state.pkg.name.trim();
      if (!packageName) return;
      setState((current) => ({ pkg: { ...current.pkg, status: 'loading', error: null } }));
      try {
        const data = await api('package', {
          sessionId: state.sessionId,
          destination: state.destination,
          packageName,
        });
        setState((current) => ({
          pkg: { ...current.pkg, status: 'ready', objects: data.objects || [], note: data.note || '', error: null },
        }));
      } catch (error) {
        setState((current) => ({ pkg: { ...current.pkg, status: 'error', error: messageOf(error) } }));
      }
    }

    // ------------------------------------------------------------- explorer tree

    function groupPackageObjects(objects) {
      const groups = new Map();
      for (const object of objects) {
        const category = (object.category || (object.type || '').split('/')[0] || 'OTHER').toUpperCase();
        const label = TYPE_FOLDER_LABELS[category] || category.toLowerCase() || 'other';
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(object);
      }
      return [...groups.entries()]
        .sort((a, b) => {
          const left = TYPE_FOLDER_ORDER.indexOf(a[0]);
          const right = TYPE_FOLDER_ORDER.indexOf(b[0]);
          return (left < 0 ? 999 : left) - (right < 0 ? 999 : right) || a[0].localeCompare(b[0]);
        })
        .map(([label, entries]) => ({
          id: label,
          label,
          objects: entries.slice().sort((a, b) => a.name.localeCompare(b.name)),
        }));
    }

    async function loadPackages(force) {
      if (!state.sessionId) return;
      if (!force && (state.packages.status === 'loading' || state.packages.status === 'ready')) return;
      setState((current) => ({ packages: { ...current.packages, status: 'loading', error: null } }));
      try {
        const data = await api('packages', {
          sessionId: state.sessionId,
          destination: state.destination,
          ...(state.treeQuery.trim() ? { query: state.treeQuery.trim() } : {}),
        });
        setState({
          packages: {
            status: 'ready',
            items: data.packages || [],
            note: data.note || '',
            error: null,
          },
        });
      } catch (error) {
        const message = messageOf(error);
        if (/unknown action|not found|HTTP 404/i.test(message)) {
          // A Host generation that predates the `packages` action: keep the
          // tree usable through $TMP/manual packages and say why discovery is
          // empty instead of painting a red failure.
          const t = runtime.ctx ? runtime.ctx.locale.bind(NS) : (key) => key;
          setState({ packages: { status: 'ready', items: [], note: t('tree.hostStale'), error: null } });
          return;
        }
        setState({ packages: { status: 'error', items: [], note: '', error: message } });
      }
    }

    function setTreeQuery(treeQuery) {
      setState({ treeQuery });
    }

    function toggleRoot() {
      setState((current) => ({ rootExpanded: !current.rootExpanded }));
    }

    function addPackage(name) {
      const packageName = String(name || '').trim().toUpperCase();
      if (!packageName) return;
      setState((current) => ({
        treeQuery: '',
        rootExpanded: true,
        manualPackages: current.manualPackages.includes(packageName)
          ? current.manualPackages
          : [...current.manualPackages, packageName],
      }));
      const alreadyExpanded = state.expandedPackages.includes(packageName);
      if (!alreadyExpanded) {
        setState((current) => ({ expandedPackages: [...current.expandedPackages, packageName] }));
      }
      void loadPackage(packageName);
    }

    function togglePackage(name) {
      const expanded = state.expandedPackages.includes(name);
      if (expanded) {
        setState((current) => ({ expandedPackages: current.expandedPackages.filter((entry) => entry !== name) }));
        return;
      }
      setState((current) => ({ rootExpanded: true, expandedPackages: [...current.expandedPackages, name] }));
      void loadPackage(name);
    }

    async function loadPackage(name, typeFilter = state.treeTypeFilter) {
      const existing = state.packageData[name];
      if (existing && (existing.status === 'loading' || existing.status === 'ready') && existing.typeFilter === typeFilter) return;
      setState((current) => ({
        packageData: {
          ...current.packageData,
          [name]: { status: 'loading', groups: [], note: '', error: null, typeFilter, truncated: false, limit: 0, count: 0 },
        },
      }));
      try {
        const data = await api('package', {
          sessionId: state.sessionId,
          destination: state.destination,
          packageName: name,
          ...(typeFilter ? { objectType: typeFilter } : {}),
        });
        const groups = groupPackageObjects(data.objects || []);
        setState((current) => ({
          packageData: {
            ...current.packageData,
            [name]: {
              status: 'ready',
              groups,
              note: data.note || '',
              error: null,
              typeFilter,
              truncated: data.truncated === true,
              limit: typeof data.limit === 'number' ? data.limit : 0,
              count: (data.objects || []).length,
            },
          },
        }));
      } catch (error) {
        setState((current) => ({
          packageData: {
            ...current.packageData,
            [name]: { status: 'error', groups: [], note: '', error: messageOf(error), typeFilter, truncated: false, limit: 0, count: 0 },
          },
        }));
      }
    }

    function setTreeTypeFilter(typeFilter) {
      const expanded = state.expandedPackages.slice();
      setState({ treeTypeFilter: typeFilter, packageData: {} });
      for (const packageName of expanded) void loadPackage(packageName, typeFilter);
    }

    function toggleType(key) {
      setState((current) => ({
        expandedTypes: current.expandedTypes.includes(key)
          ? current.expandedTypes.filter((entry) => entry !== key)
          : [...current.expandedTypes, key],
      }));
    }

    // ------------------------------------------------------------- favourites

    function favouritesKey(destination) {
      return `abapw:favourites:${destination || 'default'}`;
    }

    function loadFavourites() {
      const destination = state.destination;
      if (state.favouritesDestination === destination) return;
      let packages = [];
      let objects = [];
      try {
        const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(favouritesKey(destination));
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && Array.isArray(parsed.packages)) packages = parsed.packages.filter((entry) => typeof entry === 'string');
        if (parsed && Array.isArray(parsed.objects)) {
          objects = parsed.objects.filter(
            (entry) => entry && typeof entry.uri === 'string' && typeof entry.name === 'string' && typeof entry.type === 'string',
          );
        }
      } catch {
        packages = [];
        objects = [];
      }
      setState({ favourites: { packages, objects }, favouritesDestination: destination });
    }

    function persistFavourites(next) {
      setState({ favourites: next });
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(favouritesKey(state.destination), JSON.stringify(next));
      } catch {
        // A blocked storage backend must not break the tree; state still lives
        // for this page session.
      }
    }

    function toggleFavouritePackage(name) {
      const exists = state.favourites.packages.includes(name);
      const packages = exists
        ? state.favourites.packages.filter((entry) => entry !== name)
        : [name, ...state.favourites.packages];
      persistFavourites({ ...state.favourites, packages });
    }

    function toggleFavouriteObject(object) {
      const key = object.uri || `${object.type}:${object.name}`;
      const exists = state.favourites.objects.some((entry) => (entry.uri || `${entry.type}:${entry.name}`) === key);
      const objects = exists
        ? state.favourites.objects.filter((entry) => (entry.uri || `${entry.type}:${entry.name}`) !== key)
        : [{ destination: state.destination, uri: object.uri, type: object.type, name: object.name }, ...state.favourites.objects];
      persistFavourites({ ...state.favourites, objects });
    }

    function isFavouritePackage(name) {
      return state.favourites.packages.includes(name);
    }

    function isFavouriteObject(object) {
      const key = object.uri || `${object.type}:${object.name}`;
      return state.favourites.objects.some((entry) => (entry.uri || `${entry.type}:${entry.name}`) === key);
    }

    function toggleFavouritesExpanded() {
      setState((current) => ({ favouritesExpanded: !current.favouritesExpanded }));
    }

    function showFavouritePackage(name) {
      const known = state.packages.items.some((entry) => entry.name === name) || state.manualPackages.includes(name);
      if (!known) setState((current) => ({ manualPackages: [...current.manualPackages, name] }));
      if (!state.expandedPackages.includes(name)) {
        setState((current) => ({ expandedPackages: [...current.expandedPackages, name] }));
      }
      setState({ rootExpanded: true });
      void loadPackage(name);
    }

    async function copyText(text, t) {
      try {
        await navigator.clipboard.writeText(text);
        toast(t('editor.copied'));
      } catch {
        const area = document.createElement('textarea');
        area.value = text;
        document.body.appendChild(area);
        area.select();
        try {
          document.execCommand('copy');
          toast(t('editor.copied'));
        } catch {
          toast('clipboard unavailable', 'error');
        }
        area.remove();
      }
    }

    // -------------------------------------------------------------- utilities

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error);
    }
    function cx(...values) {
      return values.filter(Boolean).join(' ');
    }
    function formatTime(iso) {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return '';
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    function relativeTime(iso, t) {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return '';
      const seconds = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
      if (seconds < 45) return t('time.now');
      const minutes = Math.round(seconds / 60);
      if (minutes < 60) return t('time.minutes', { count: minutes });
      const hours = Math.round(minutes / 60);
      return t('time.hours', { count: hours });
    }

    function useT(ctx) {
      const [, force] = React.useState(0);
      React.useEffect(() => {
        if (!ctx) return undefined;
        return ctx.locale.subscribe(() => force((value) => value + 1));
      }, [ctx]);
      return ctx ? ctx.locale.bind(NS) : (key) => key;
    }

    // ----------------------------------------------------------------- icons

    const ICONS = {
      workbench: [
        ['rect', { x: 3.5, y: 4.5, width: 17, height: 15, rx: 2.5 }],
        ['path', { d: 'M9 4.5v15' }],
        ['path', { d: 'M12.5 9h5M12.5 12h4M12.5 15h5' }],
      ],
      files: [
        ['path', { d: 'M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9v8.5A1.5 1.5 0 0 1 19 19H5A1.5 1.5 0 0 1 3.5 17.5Z' }],
        ['path', { d: 'M3.5 9h17' }],
      ],
      changes: [
        ['circle', { cx: 6.5, cy: 6.5, r: 2 }],
        ['circle', { cx: 17.5, cy: 17.5, r: 2 }],
        ['path', { d: 'M8.5 6.5h5A3.5 3.5 0 0 1 17 10v3' }],
        ['path', { d: 'M15.5 17.5h-5A3.5 3.5 0 0 1 7 14v-3' }],
      ],
      search: [
        ['circle', { cx: 10.5, cy: 10.5, r: 6.5 }],
        ['path', { d: 'm15.5 15.5 4 4' }],
      ],
      refresh: [
        ['path', { d: 'M20 12a8 8 0 1 1-2.3-5.6' }],
        ['path', { d: 'M20 4v5h-5' }],
      ],
      close: [['path', { d: 'M6 6l12 12M18 6 6 18' }]],
      file: [
        ['path', { d: 'M6 3.5h7l5 5V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20Z' }],
        ['path', { d: 'M13 3.5v5h5' }],
      ],
      diff: [
        ['path', { d: 'M5 8.5h5M7.5 6v5' }],
        ['path', { d: 'M14 15.5h6' }],
        ['path', { d: 'M5 17h6' }],
        ['path', { d: 'M14 7h6' }],
      ],
      abap: [
        ['rect', { x: 3.5, y: 4.5, width: 17, height: 15, rx: 2.5 }],
        ['path', { d: 'M8 10l-2 2.5L8 15M12.5 9l-1.5 6M16 10l2 2.5L16 15' }],
      ],
      chevron: [['path', { d: 'm9 6 6 6-6 6' }]],
      info: [
        ['circle', { cx: 12, cy: 12, r: 8.5 }],
        ['path', { d: 'M12 11v5.5' }],
        ['circle', { cx: 12, cy: 7.8, r: 0.9, fill: 'currentColor', stroke: 'none' }],
      ],
      closeTab: [['path', { d: 'M7 7l10 10M17 7 7 17' }]],
      plus: [['path', { d: 'M12 5v14M5 12h14' }]],
      clock: [
        ['circle', { cx: 12, cy: 12, r: 8.5 }],
        ['path', { d: 'M12 7.5V12l3 2' }],
      ],
      book: [
        ['path', { d: 'M4.5 6A2.5 2.5 0 0 1 7 3.5h5V20H7a2.5 2.5 0 0 0-2.5 2.5Z' }],
        ['path', { d: 'M12 3.5h5A2.5 2.5 0 0 1 19.5 6v16.5A2.5 2.5 0 0 0 17 20h-5' }],
      ],
      sidebarCollapse: [
        ['rect', { x: 3.5, y: 4.5, width: 17, height: 15, rx: 2 }],
        ['path', { d: 'M9 4.5v15M15 9l-3 3 3 3' }],
      ],
      sidebarExpand: [
        ['rect', { x: 3.5, y: 4.5, width: 17, height: 15, rx: 2 }],
        ['path', { d: 'M9 4.5v15M12.5 9l3 3-3 3' }],
      ],
      star: [
        ['path', { d: 'm12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9Z' }],
      ],
      starFilled: [
        ['path', { d: 'm12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9Z', fill: 'currentColor' }],
      ],
    };

    function Icon({ name, size = 16 }) {
      const shapes = ICONS[name] || ICONS.file;
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          focusable: false,
        },
        shapes.map(([tag, attrs], index) => h(tag, { key: index, ...attrs })),
      );
    }

    // ---------------------------------------------------- ABAP syntax colours

    const KEYWORDS = new Set(
      (
        'ABSTRACT ADD ADD-CORRESPONDING ALIAS AND APPEND AS ASSIGN AT AUTHORITY-CHECK BACK BEGIN BETWEEN BREAK-POINT ' +
        'CALL CASE CATCH CHANGING CHECK CLASS CLASS-DATA CLASS-EVENTS CLASS-METHODS CLEAR CLOSE COLLECT COMMIT COMMON ' +
        'COMPONENTS CONDENSE CONSTANTS CONTINUE CONVERT CREATE DATA DEFINE DELETE DESCRIBE DIVIDE DO ELSE ELSEIF END ' +
        'ENDAT ENDCASE ENDCLASS ENDDO ENDEXEC ENDFORM ENDFUNCTION ENDIF ENDINTERFACE ENDLOOP ENDMETHOD ENDMODULE ENDON ' +
        'ENDPROVIDE ENDSELECT ENDTRY ENDWHILE ENHANCEMENT EXIT EXPORT EXTENDS FETCH FIELD FIELD-SYMBOLS FIELDS FINAL ' +
        'FOR FORM FORMAT FREE FUNCTION FUNCTION-POOL GET GLOBAL IF IMPLEMENTS IMPORT IN INCLUDE INITIALIZATION INNER ' +
        'INSERT INTERFACE INTERVALS INTO IS LANGUAGE LEAVE LIKE LINE LOAD LOCAL LOOP MESSAGE METHOD METHODS MODIFY ' +
        'MODULE MOVE MOVE-CORRESPONDING NEW NEXT NOT OBJ OCCURS OF ON OPEN OPTIONAL OTHERS PACKAGE PARAMETERS PERFORM ' +
        'PRIVATE PROTECTED PROVIDE PUBLIC PUT RAISE RANGES READ RECEIVE REF REFERENCE REFRESH REJECT REPLACE REPORT ' +
        'RESERVED RESTORE RETURN RETURNING SELECT SELECT-OPTIONS SET SHIFT SINGLE SORT SPLIT STARTING STATICS STOP ' +
        'STRUCTURE SUBMIT SUBTRACT SUM SUPER TABLES TESTING THEN THROW TIMES TO TRANSACTION TRY TYPE TYPES UNASSIGN ' +
        'UNIQUE UPDATE USING VALUE VALUES WHEN WHILE WITH WORK WRITE XOR ZONE RAISE EVENT EVENTS READ-ONLY NO-EXTENSION ' +
        'NO-ZERO VALUE-REQUIRED DEFAULT DEFERRED MESSAGE-ID USER-COMMAND'
      ).split(/\s+/),
    );

    /** Lightweight ABAP highlighter: comments, strings, numbers, keywords. */
    function highlightAbap(line) {
      if (typeof line !== 'string' || line.length === 0) return [line || ''];
      if (line.startsWith('*')) return [h('span', { key: 0, className: 'abapw-com' }, line)];
      const out = [];
      let index = 0;
      let key = 0;
      while (index < line.length) {
        const char = line[index];
        if (char === '"') {
          out.push(h('span', { key: key++, className: 'abapw-com' }, line.slice(index)));
          break;
        }
        if (char === "'") {
          let end = index + 1;
          while (end < line.length) {
            if (line[end] === "'") {
              if (line[end + 1] === "'") {
                end += 2;
                continue;
              }
              end += 1;
              break;
            }
            end += 1;
          }
          out.push(h('span', { key: key++, className: 'abapw-str' }, line.slice(index, end)));
          index = end;
          continue;
        }
        if (char === '|' || char === '`') {
          const close = line.indexOf(char, index + 1);
          const end = close < 0 ? line.length : close + 1;
          out.push(h('span', { key: key++, className: 'abapw-str' }, line.slice(index, end)));
          index = end;
          continue;
        }
        if (/[A-Za-z_]/.test(char)) {
          let end = index + 1;
          while (end < line.length && /[A-Za-z0-9_-]/.test(line[end])) end += 1;
          const word = line.slice(index, end);
          if (KEYWORDS.has(word.toUpperCase())) {
            out.push(h('span', { key: key++, className: 'abapw-kw' }, word));
          } else {
            out.push(word);
          }
          index = end;
          continue;
        }
        if (/[0-9]/.test(char)) {
          let end = index + 1;
          while (end < line.length && /[0-9._]/.test(line[end])) end += 1;
          out.push(h('span', { key: key++, className: 'abapw-num' }, line.slice(index, end)));
          index = end;
          continue;
        }
        out.push(char);
        index += 1;
      }
      return out;
    }

    // ------------------------------------------------------------ diff model

    function parseUnified(text) {
      const hunks = [];
      let hunk = null;
      for (const raw of String(text || '').split('\n')) {
        if (raw.startsWith('--- ') || raw.startsWith('+++ ')) continue;
        const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw);
        if (header) {
          hunk = { header: raw, oldNo: Number(header[1]), newNo: Number(header[3]), rows: [] };
          hunks.push(hunk);
          continue;
        }
        if (!hunk) continue;
        if (raw.startsWith('+')) hunk.rows.push({ kind: 'add', text: raw.slice(1), newNo: hunk.newNo++ });
        else if (raw.startsWith('-')) hunk.rows.push({ kind: 'del', text: raw.slice(1), oldNo: hunk.oldNo++ });
        else if (raw.startsWith(' ')) {
          hunk.rows.push({ kind: 'ctx', text: raw.slice(1), oldNo: hunk.oldNo++, newNo: hunk.newNo++ });
        } else if (raw.length > 0) {
          hunk.rows.push({ kind: 'ctx', text: raw, oldNo: hunk.oldNo++, newNo: hunk.newNo++ });
        }
      }
      return hunks;
    }

    function buildUnifiedRows(hunks) {
      const rows = [];
      for (const hunk of hunks) {
        rows.push({ kind: 'hunk', text: hunk.header });
        for (const row of hunk.rows) rows.push(row);
      }
      return rows;
    }

    function buildSideRows(hunks) {
      const rows = [];
      for (const hunk of hunks) {
        rows.push({ kind: 'hunk', text: hunk.header });
        let index = 0;
        while (index < hunk.rows.length) {
          const row = hunk.rows[index];
          if (row.kind === 'ctx') {
            rows.push({ kind: 'ctx', left: row, right: row });
            index += 1;
            continue;
          }
          const dels = [];
          const adds = [];
          while (index < hunk.rows.length && hunk.rows[index].kind === 'del') dels.push(hunk.rows[index++]);
          while (index < hunk.rows.length && hunk.rows[index].kind === 'add') adds.push(hunk.rows[index++]);
          if (dels.length === 0 && adds.length === 0) {
            index += 1;
            continue;
          }
          for (let pair = 0; pair < Math.max(dels.length, adds.length); pair += 1) {
            rows.push({ kind: 'pair', left: dels[pair], right: adds[pair] });
          }
        }
      }
      return rows;
    }

    // --------------------------------------------------------------- virtual

    function VirtualList({ items, rowHeight = 20, renderRow, className }) {
      const ref = React.useRef(null);
      const [range, setRange] = React.useState({ start: 0, end: 80 });
      const update = React.useCallback(() => {
        const element = ref.current;
        if (!element) return;
        const start = Math.max(0, Math.floor(element.scrollTop / rowHeight) - 20);
        const visible = Math.ceil((element.clientHeight || 600) / rowHeight) + 40;
        const end = Math.min(items.length, start + visible);
        setRange((previous) => (previous.start === start && previous.end === end ? previous : { start, end }));
      }, [items.length, rowHeight]);
      React.useEffect(() => {
        update();
        const element = ref.current;
        if (!element || typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(update);
        observer.observe(element);
        return () => observer.disconnect();
      }, [update]);
      // A shorter file (or a switch to a tab with fewer rows) must not leave
      // the viewport parked past the new item count.
      React.useEffect(() => {
        setRange((previous) => (previous.start >= items.length ? { start: 0, end: Math.min(items.length, 80) } : previous));
      }, [items.length]);
      return h(
        'div',
        { ref, className: cx('abapw-scroll', className), onScroll: update },
        h(
          'div',
          { className: 'abapw-vlist', style: { height: `${items.length * rowHeight}px` } },
          items.slice(range.start, range.end).map((item, offset) => {
            const index = range.start + offset;
            return h(
              'div',
              {
                key: index,
                className: 'abapw-vrow',
                style: {
                  position: 'absolute',
                  top: `${index * rowHeight}px`,
                  left: 0,
                  height: `${rowHeight}px`,
                  minWidth: '100%',
                  width: 'max-content',
                },
              },
              renderRow(item, index),
            );
          }),
        ),
      );
    }

    function CodeLine({ number, text }) {
      return h(
        'div',
        { className: 'abapw-line', style: { height: '20px' } },
        h('span', { className: 'abapw-gutter' }, number === undefined ? '' : String(number)),
        h('span', { className: 'abapw-text' }, highlightAbap(text)),
      );
    }

    /**
     * Right-sidebar tab body. The pane owns its session (the tab is
     * session-scoped), so `attach()` syncs the shared store whenever this body
     * is mounted for a session. The native tab strip owns close/resize/split;
     * no full-window surface is involved.
     */
    function WorkbenchPane(props) {
      const ctx = runtime.ctx;
      const t = useT(ctx);
      const current = useWorkbench();
      const sessionId = props.sessionId;

      React.useEffect(() => {
        if (sessionId) attach(sessionId);
      }, [sessionId]);

      React.useEffect(() => {
        if (!sessionId || current.sessionId !== sessionId) return undefined;
        const timer = setInterval(() => {
          void refresh(true);
        }, 4000);
        return () => clearInterval(timer);
      }, [sessionId, current.sessionId]);

      if (!sessionId) {
        return h(
          'div',
          { className: 'abapw-root abapw-pane' },
          h('style', { key: 'style' }, WORKBENCH_CSS),
          h(EmptyBlock, { title: t('empty.noSession'), body: t('empty.noSessionBody'), icon: 'workbench' }),
        );
      }
      if (current.sessionId !== sessionId) {
        return h(
          'div',
          { className: 'abapw-root abapw-pane' },
          h('style', { key: 'style' }, WORKBENCH_CSS),
          h(LoadingPane, { t }),
        );
      }

      return h(
        'div',
        { className: 'abapw-root abapw-pane', 'data-abap-workbench': '' },
        h('style', { key: 'style' }, WORKBENCH_CSS),
        h(
          'div',
          { className: 'abapw-body' },
          h(ActivityBar, { t }),
          current.sidebarCollapsed ? null : h(SidePanel, { t }),
          h(MainArea, { t }),
        ),
        h(StatusBar, { t }),
        current.toast ? h(Toast, { toast: current.toast }) : null,
      );
    }
    function ActivityBar({ t }) {
      const current = useWorkbench();
      const changeCount = current.bootstrap && current.bootstrap.changes ? current.bootstrap.changes.length : 0;
      const readCount = current.bootstrap && current.bootstrap.reads ? current.bootstrap.reads.length : 0;
      return h(
        'nav',
        { className: 'abapw-activity', 'aria-label': t('title') },
        h(
          'button',
          {
            type: 'button',
            className: 'abapw-act',
            'data-active': current.view === 'changes' ? 'true' : 'false',
            title: t('activity.changes'),
            onClick: () => setView('changes'),
          },
          h(Icon, { name: 'changes', size: 19 }),
          changeCount > 0 ? h('span', { className: 'abapw-act-badge' }, changeCount > 99 ? '99+' : String(changeCount)) : null,
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'abapw-act',
            'data-active': current.view === 'reads' ? 'true' : 'false',
            title: t('activity.reads'),
            onClick: () => setView('reads'),
          },
          h(Icon, { name: 'book', size: 19 }),
          readCount > 0 ? h('span', { className: 'abapw-act-badge' }, readCount > 99 ? '99+' : String(readCount)) : null,
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'abapw-act',
            'data-active': current.view === 'explorer' ? 'true' : 'false',
            title: t('activity.explorer'),
            onClick: () => setView('explorer'),
          },
          h(Icon, { name: 'files', size: 19 }),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'abapw-act',
            'data-active': current.view === 'explorer' && current.explorerTab === 'search' ? 'true' : 'false',
            title: t('activity.search'),
            onClick: () => setExplorerTab('search'),
          },
          h(Icon, { name: 'search', size: 19 }),
        ),
        h('div', { className: 'abapw-spacer' }),
        h(
          'button',
          {
            type: 'button',
            className: 'abapw-act abapw-act-muted',
            title: current.sidebarCollapsed ? t('side.expand') : t('side.collapse'),
            onClick: () => setSidebarCollapsed(!current.sidebarCollapsed),
          },
          h(Icon, { name: current.sidebarCollapsed ? 'sidebarExpand' : 'sidebarCollapse', size: 18 }),
        ),
        h(
          'button',
          { type: 'button', className: 'abapw-act abapw-act-muted', title: t('refresh'), onClick: () => void refresh(false) },
          h(Icon, { name: 'refresh', size: 17 }),
        ),
      );
    }

    function SidePanel({ t }) {
      const current = useWorkbench();
      return h(
        'aside',
        { className: 'abapw-side' },
        h(
          'div',
          { className: 'abapw-side-head' },
          h(
            'span',
            null,
            current.view === 'changes' ? t('side.changes') : current.view === 'reads' ? t('side.reads') : t('side.explorer'),
          ),
          h(
            'div',
            { className: 'abapw-side-head-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'abapw-icon-btn abapw-icon-btn-sm',
                title: t('side.collapse'),
                onClick: () => setSidebarCollapsed(true),
              },
              h(Icon, { name: 'sidebarCollapse', size: 13 }),
            ),
            h(
              'button',
              { type: 'button', className: 'abapw-icon-btn abapw-icon-btn-sm', title: t('side.refresh'), onClick: () => void refresh(false) },
              h(Icon, { name: 'refresh', size: 13 }),
            ),
          ),
        ),
        h(
          'div',
          { className: 'abapw-side-body' },
          current.view === 'changes' ? h(ChangesView, { t }) : current.view === 'reads' ? h(ReadsView, { t }) : h(ExplorerView, { t }),
        ),
      );
    }

    function ChangesView({ t }) {
      const current = useWorkbench();
      const bootstrap = current.bootstrap;
      if (current.status === 'loading' && !bootstrap) return h(LoadingPane, { t });
      if (current.status === 'error' && !bootstrap) return h(ErrorPane, { t, error: current.error, onRetry: () => void refresh(false) });
      const changes = (bootstrap && bootstrap.changes) || [];
      const filter = current.filter.trim().toLowerCase();
      const visible = filter
        ? changes.filter((change) => `${change.name} ${change.type} ${change.tool} ${change.destination}`.toLowerCase().includes(filter))
        : changes;
      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'abapw-side-tools' },
          h('input', {
            className: 'abapw-input abapw-filter',
            placeholder: t('side.filter'),
            value: current.filter,
            onChange: (event) => setFilter(event.target.value),
            spellCheck: false,
          }),
        ),
        visible.length === 0
          ? h(EmptyBlock, { title: t('changes.empty.title'), body: t('changes.empty.body'), icon: 'changes' })
          : h(
              'div',
              { className: 'abapw-list' },
              visible.map((change) =>
                h(
                  'button',
                  {
                    key: change.id,
                    type: 'button',
                    className: 'abapw-row abapw-change-row',
                    onClick: () => openChange(change),
                    title: `${change.name} · ${change.destination}`,
                  },
                  h('span', { className: cx('abapw-status-letter', `abapw-status-${change.status}`) }, change.status === 'created' ? 'A' : change.status === 'deleted' ? 'D' : 'M'),
                  h(
                    'span',
                    { className: 'abapw-row-main' },
                    h('span', { className: 'abapw-row-title' }, change.name),
                    h(
                      'span',
                      { className: 'abapw-row-sub' },
                      h('span', { className: 'abapw-type' }, change.type),
                      h('span', { className: 'abapw-sep' }, '·'),
                      h('span', null, change.destination),
                      h('span', { className: 'abapw-sep' }, '·'),
                      h('span', null, relativeTime(change.at, t)),
                    ),
                  ),
                  h(
                    'span',
                    { className: 'abapw-row-stats' },
                    change.added > 0 ? h('span', { className: 'abapw-add' }, `+${change.added}`) : null,
                    change.removed > 0 ? h('span', { className: 'abapw-del' }, `-${change.removed}`) : null,
                  ),
                ),
              ),
            ),
        (bootstrap && bootstrap.reads ? bootstrap.reads.length : 0) > 0
          ? h(
              'button',
              { type: 'button', className: 'abapw-crosslink', onClick: () => setView('reads') },
              h(Icon, { name: 'book', size: 13 }),
              h('span', null, t('activity.reads')),
              h('span', { className: 'abapw-crosslink-count' }, String(bootstrap.reads.length)),
            )
          : null,
      );
    }

    function ReadsView({ t }) {
      const current = useWorkbench();
      const bootstrap = current.bootstrap;
      if (current.status === 'loading' && !bootstrap) return h(LoadingPane, { t });
      if (current.status === 'error' && !bootstrap) return h(ErrorPane, { t, error: current.error, onRetry: () => void refresh(false) });
      const reads = (bootstrap && bootstrap.reads) || [];
      const filter = current.readFilter.trim().toLowerCase();
      const visible = filter
        ? reads.filter((read) => `${read.name} ${read.type} ${read.destination} ${read.description || ''}`.toLowerCase().includes(filter))
        : reads;
      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'abapw-side-tools' },
          h('input', {
            className: 'abapw-input abapw-filter',
            placeholder: t('reads.filter'),
            value: current.readFilter,
            onChange: (event) => setReadFilter(event.target.value),
            spellCheck: false,
          }),
        ),
        visible.length === 0
          ? h(EmptyBlock, { title: t('reads.empty.title'), body: t('reads.empty.body'), icon: 'book' })
          : h(
              'div',
              { className: 'abapw-list' },
              visible.map((read) =>
                h(
                  'button',
                  {
                    key: `${read.id}:${read.at}`,
                    type: 'button',
                    className: 'abapw-row',
                    onClick: () => openSource({ destination: read.destination, uri: read.uri, type: read.type, name: read.name }),
                    title: `${read.name} · ${read.destination}`,
                  },
                  h(Icon, { name: 'book', size: 15 }),
                  h(
                    'span',
                    { className: 'abapw-row-main' },
                    h('span', { className: 'abapw-row-title' }, read.name),
                    h(
                      'span',
                      { className: 'abapw-row-sub' },
                      h('span', { className: 'abapw-type' }, read.type),
                      h('span', null, read.destination),
                      read.description ? h('span', { className: 'abapw-ellipsis' }, read.description) : null,
                    ),
                  ),
                  h(
                    'span',
                    { className: 'abapw-row-stats' },
                    typeof read.totalLines === 'number' ? h('span', { className: 'abapw-mono-dim' }, `${read.totalLines}L`) : null,
                  ),
                  h('span', { className: 'abapw-row-time' }, relativeTime(read.at, t)),
                ),
              ),
            ),
        (bootstrap && bootstrap.changes ? bootstrap.changes.length : 0) > 0
          ? h(
              'button',
              { type: 'button', className: 'abapw-crosslink', onClick: () => setView('changes') },
              h(Icon, { name: 'changes', size: 13 }),
              h('span', null, t('activity.changes')),
              h('span', { className: 'abapw-crosslink-count' }, String(bootstrap.changes.length)),
            )
          : null,
      );
    }

    function TreeChevron({ expanded }) {
      return h(
        'span',
        { className: 'abapw-tree-chevron', 'data-expanded': expanded ? 'true' : 'false', 'aria-hidden': true },
        h(Icon, { name: 'chevron', size: 10 }),
      );
    }

    function TreeView({ t }) {
      const current = useWorkbench();
      React.useEffect(() => {
        if (current.packages.status === 'idle') void loadPackages(false);
      }, [current.sessionId, current.destination]);
      React.useEffect(() => {
        loadFavourites();
      }, [current.destination]);

      const discovered = (current.packages.items || []).map((entry) => entry.name);
      const names = [...new Set(['$TMP', ...discovered, ...current.manualPackages].filter(Boolean))];
      names.sort((left, right) => (left === '$TMP' ? -1 : right === '$TMP' ? 1 : left.localeCompare(right)));
      const descriptions = new Map((current.packages.items || []).map((entry) => [entry.name, entry.description]));
      const discoveredCount = discovered.length;
      const favouritePackages = current.favourites.packages || [];
      const favouriteObjects = current.favourites.objects || [];
      const favouriteCount = favouritePackages.length + favouriteObjects.length;

      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'abapw-side-tools abapw-search-tools' },
          h('input', {
            className: 'abapw-input',
            placeholder: t('tree.addPlaceholder'),
            value: current.treeQuery,
            spellCheck: false,
            onChange: (event) => setTreeQuery(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter') addPackage(current.treeQuery);
            },
          }),
          h('button', { type: 'button', className: 'abapw-btn abapw-btn-primary', onClick: () => addPackage(current.treeQuery) }, t('tree.add')),
          h(
            'button',
            { type: 'button', className: 'abapw-icon-btn abapw-icon-btn-sm', title: t('tree.refresh'), onClick: () => void loadPackages(true) },
            h(Icon, { name: 'refresh', size: 13 }),
          ),
        ),
        current.packages.error ? h('div', { className: 'abapw-error-inline' }, current.packages.error) : null,
        current.packages.note ? h('div', { className: 'abapw-note' }, current.packages.note) : null,
        discoveredCount === 0 && current.manualPackages.length === 0 && !current.packages.note
          ? h('div', { className: 'abapw-tree-muted' }, t('tree.empty'))
          : null,
        h(
          'div',
          { className: 'abapw-tree-filter' },
          h('span', { className: 'abapw-tree-filter-label' }, t('tree.typeFilter')),
          h(
            'select',
            {
              className: 'abapw-select',
              value: current.treeTypeFilter,
              title: t('tree.typeFilter'),
              onChange: (event) => setTreeTypeFilter(event.target.value),
            },
            TREE_TYPE_FILTERS.map(([value, label]) => h('option', { key: value, value }, label)),
          ),
        ),
        h('div', { className: 'abapw-tree-muted abapw-tree-cap-hint' }, t('tree.capHint')),
        h(
          'div',
          { className: 'abapw-tree', role: 'tree' },
          h(
            'button',
            {
              type: 'button',
              className: 'abapw-tree-row',
              role: 'treeitem',
              'aria-expanded': current.favouritesExpanded,
              onClick: toggleFavouritesExpanded,
            },
            h(TreeChevron, { expanded: current.favouritesExpanded }),
            h(Icon, { name: 'starFilled', size: 13 }),
            h('span', { className: 'abapw-tree-label' }, t('tree.favourites')),
            h('span', { className: 'abapw-tree-count' }, String(favouriteCount)),
          ),
          current.favouritesExpanded
            ? favouriteCount === 0
              ? h('div', { className: 'abapw-tree-muted' }, t('tree.favouritesEmpty'))
              : [
                  ...favouritePackages.map((name) =>
                    h(
                      'div',
                      { className: 'abapw-tree-line', key: `fav-pkg:${name}` },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'abapw-tree-row',
                          style: { paddingLeft: '20px' },
                          title: name,
                          onClick: () => showFavouritePackage(name),
                        },
                        h(Icon, { name: 'files', size: 14 }),
                        h('span', { className: 'abapw-tree-label' }, name),
                      ),
                      h(
                        'button',
                        { type: 'button', className: 'abapw-star', 'data-fav': 'true', title: t('tree.unstar'), onClick: () => toggleFavouritePackage(name) },
                        h(Icon, { name: 'starFilled', size: 12 }),
                      ),
                    ),
                  ),
                  ...favouriteObjects.map((object) =>
                    h(
                      'div',
                      { className: 'abapw-tree-line', key: `fav-obj:${object.uri || `${object.type}:${object.name}`}` },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'abapw-tree-row abapw-tree-object',
                          style: { paddingLeft: '20px' },
                          title: `${object.name} · ${object.destination || ''}`,
                          onClick: () =>
                            openSource({
                              destination: object.destination || current.destination,
                              uri: object.uri,
                              type: object.type,
                              name: object.name,
                            }),
                        },
                        h(Icon, { name: 'file', size: 13 }),
                        h('span', { className: 'abapw-tree-label' }, object.name),
                        h('span', { className: 'abapw-type' }, object.type),
                      ),
                      h(
                        'button',
                        { type: 'button', className: 'abapw-star', 'data-fav': 'true', title: t('tree.unstar'), onClick: () => toggleFavouriteObject(object) },
                        h(Icon, { name: 'starFilled', size: 12 }),
                      ),
                    ),
                  ),
                ]
            : null,
        ),
        h(
          'div',
          { className: 'abapw-tree', role: 'tree' },
          h(
            'button',
            { type: 'button', className: 'abapw-tree-row', role: 'treeitem', 'aria-expanded': current.rootExpanded, onClick: toggleRoot },
            h(TreeChevron, { expanded: current.rootExpanded }),
            h(Icon, { name: 'files', size: 14 }),
            h('span', { className: 'abapw-tree-label' }, t('tree.packages')),
            h('span', { className: 'abapw-tree-count' }, String(names.length)),
          ),
          current.rootExpanded
            ? names.map((packageName) => {
                const data = current.packageData[packageName];
                const expanded = current.expandedPackages.includes(packageName);
                const description = descriptions.get(packageName);
                const count = data && data.status === 'ready' ? data.count : undefined;
                return h(
                  React.Fragment,
                  { key: packageName },
                  h(
                    'div',
                    { className: 'abapw-tree-line' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'abapw-tree-row',
                        role: 'treeitem',
                        'aria-expanded': expanded,
                        title: description ? `${packageName} · ${description}` : packageName,
                        style: { paddingLeft: '20px' },
                        onClick: () => togglePackage(packageName),
                      },
                      h(TreeChevron, { expanded }),
                      h(Icon, { name: 'files', size: 14 }),
                      h('span', { className: 'abapw-tree-label' }, packageName),
                      data && data.status === 'loading' ? h('span', { className: 'abapw-tree-count' }, '…') : null,
                      data && data.status === 'error' ? h('span', { className: 'abapw-tree-count abapw-tree-count-error' }, '!') : null,
                      count !== undefined ? h('span', { className: 'abapw-tree-count' }, `${count}${data.truncated ? '+' : ''}`) : null,
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'abapw-star',
                        'data-fav': isFavouritePackage(packageName) ? 'true' : 'false',
                        title: isFavouritePackage(packageName) ? t('tree.unstar') : t('tree.star'),
                        onClick: () => toggleFavouritePackage(packageName),
                      },
                      h(Icon, { name: isFavouritePackage(packageName) ? 'starFilled' : 'star', size: 12 }),
                    ),
                  ),
                  expanded && data && data.status === 'loading' ? h('div', { className: 'abapw-tree-muted' }, t('tree.loading')) : null,
                  expanded && data && data.status === 'error' ? h('div', { className: 'abapw-tree-error' }, data.error) : null,
                  expanded && data && data.status === 'ready' && data.truncated
                    ? h('div', { className: 'abapw-tree-muted' }, t('tree.truncated', { count: data.count, limit: data.limit }))
                    : null,
                  expanded && data && data.status === 'ready'
                    ? data.groups.length === 0
                      ? h('div', { className: 'abapw-tree-muted' }, t('tree.emptyPackage'))
                      : data.groups.map((group) => {
                          const groupKey = `${packageName}::${group.id}`;
                          const groupExpanded = current.expandedTypes.includes(groupKey);
                          return h(
                            React.Fragment,
                            { key: groupKey },
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'abapw-tree-row',
                                role: 'treeitem',
                                'aria-expanded': groupExpanded,
                                style: { paddingLeft: '34px' },
                                onClick: () => toggleType(groupKey),
                              },
                              h(TreeChevron, { expanded: groupExpanded }),
                              h(Icon, { name: 'files', size: 14 }),
                              h('span', { className: 'abapw-tree-label' }, group.label),
                              h('span', { className: 'abapw-tree-count' }, String(group.objects.length)),
                            ),
                            groupExpanded
                              ? group.objects.map((object) =>
                                  h(
                                    'div',
                                    { className: 'abapw-tree-line', key: object.uri || object.name },
                                    h(
                                      'button',
                                      {
                                        type: 'button',
                                        className: 'abapw-tree-row abapw-tree-object',
                                        role: 'treeitem',
                                        title: object.name,
                                        style: { paddingLeft: '48px' },
                                        onClick: () =>
                                          openSource({
                                            destination: current.destination,
                                            uri: object.uri,
                                            type: object.type,
                                            name: object.name,
                                          }),
                                      },
                                      h(Icon, { name: 'file', size: 13 }),
                                      h('span', { className: 'abapw-tree-label' }, object.name),
                                      h('span', { className: 'abapw-type' }, object.type),
                                    ),
                                    h(
                                      'button',
                                      {
                                        type: 'button',
                                        className: 'abapw-star',
                                        'data-fav': isFavouriteObject(object) ? 'true' : 'false',
                                        title: isFavouriteObject(object) ? t('tree.unstar') : t('tree.star'),
                                        onClick: () => toggleFavouriteObject(object),
                                      },
                                      h(Icon, { name: isFavouriteObject(object) ? 'starFilled' : 'star', size: 12 }),
                                    ),
                                  ),
                                )
                              : null,
                          );
                        })
                    : null,
                );
              })
            : null,
        ),
      );
    }

    function ExplorerView({ t }) {
      const current = useWorkbench();
      const bootstrap = current.bootstrap;
      if (current.status === 'loading' && !bootstrap) return h(LoadingPane, { t });
      if (current.status === 'error' && !bootstrap) {
        return h(ErrorPane, { t, error: current.error, onRetry: () => void refresh(false) });
      }
      const destinations = (bootstrap && bootstrap.destinations) || [];
      const tabs = [
        ['tree', t('side.tree')],
        ['search', t('side.search')],
      ];
      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'abapw-side-tools' },
          h(
            'select',
            {
              className: 'abapw-select',
              value: current.destination || '',
              onChange: (event) => setDestination(event.target.value || null),
              title: t('side.destination'),
            },
            destinations.length === 0 ? h('option', { value: '' }, t('empty.destinations')) : null,
            destinations.map((destination) =>
              h('option', { key: destination.name, value: destination.name }, `${destination.name}${destination.mock ? ' · demo' : ''}`),
            ),
          ),
          h(
            'div',
            { className: 'abapw-seg' },
            tabs.map(([id, label]) =>
              h(
                'button',
                {
                  key: id,
                  type: 'button',
                  className: 'abapw-seg-btn',
                  'data-active': current.explorerTab === id ? 'true' : 'false',
                  onClick: () => setExplorerTab(id),
                },
                label,
              ),
            ),
          ),
        ),
        current.explorerTab === 'search' ? h(SearchView, { t }) : h(TreeView, { t }),
      );
    }

    function SearchView({ t }) {
      const current = useWorkbench();
      const search = current.search;
      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'abapw-side-tools abapw-search-tools' },
          h('input', {
            className: 'abapw-input',
            placeholder: t('search.placeholder'),
            value: search.query,
            spellCheck: false,
            onChange: (event) => setSearchQuery(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter') void runSearch();
            },
          }),
          h('button', { type: 'button', className: 'abapw-btn abapw-btn-primary', disabled: search.status === 'loading', onClick: () => void runSearch() }, search.status === 'loading' ? '…' : t('search.run')),
        ),
        search.error ? h('div', { className: 'abapw-error-inline' }, search.error) : null,
        search.note ? h('div', { className: 'abapw-note' }, search.note) : null,
        search.status === 'idle' ? h(EmptyBlock, { title: t('side.search'), body: t('search.empty'), icon: 'search' }) : null,
        search.status === 'ready' && search.results.length === 0 ? h(EmptyBlock, { title: t('search.noResults'), body: '', icon: 'search' }) : null,
        search.results.length > 0
          ? h(
              'div',
              { className: 'abapw-list' },
              search.results.map((hit) =>
                h(
                  'button',
                  {
                    key: `${hit.uri}:${hit.name}`,
                    type: 'button',
                    className: 'abapw-row',
                    onClick: () => openSource({ destination: current.destination, uri: hit.uri, type: hit.type, name: hit.name }),
                    title: hit.name,
                  },
                  h(Icon, { name: 'file', size: 15 }),
                  h(
                    'span',
                    { className: 'abapw-row-main' },
                    h('span', { className: 'abapw-row-title' }, hit.name),
                    h(
                      'span',
                      { className: 'abapw-row-sub' },
                      h('span', { className: 'abapw-type' }, hit.type),
                      hit.description ? h('span', { className: 'abapw-ellipsis' }, hit.description) : null,
                      hit.packageName ? h('span', { className: 'abapw-mono-dim' }, hit.packageName) : null,
                    ),
                  ),
                ),
              ),
            )
          : null,
      );
    }

    function PackageView({ t }) {
      const current = useWorkbench();
      const pkg = current.pkg;
      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'abapw-side-tools abapw-search-tools' },
          h('input', {
            className: 'abapw-input',
            placeholder: t('package.placeholder'),
            value: pkg.name,
            spellCheck: false,
            onChange: (event) => setPackageName(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter') void runPackage();
            },
          }),
          h('button', { type: 'button', className: 'abapw-btn abapw-btn-primary', disabled: pkg.status === 'loading', onClick: () => void runPackage() }, pkg.status === 'loading' ? '…' : t('package.run')),
        ),
        pkg.error ? h('div', { className: 'abapw-error-inline' }, pkg.error) : null,
        pkg.note ? h('div', { className: 'abapw-note' }, pkg.note) : null,
        pkg.status === 'idle' ? h(EmptyBlock, { title: t('side.package'), body: t('package.empty'), icon: 'files' }) : null,
        pkg.objects.length > 0
          ? h(
              'div',
              { className: 'abapw-list' },
              pkg.objects.map((object) =>
                h(
                  'button',
                  {
                    key: `${object.uri}:${object.name}`,
                    type: 'button',
                    className: 'abapw-row',
                    onClick: () => openSource({ destination: current.destination, uri: object.uri, type: object.type, name: object.name }),
                  },
                  h(Icon, { name: 'file', size: 15 }),
                  h(
                    'span',
                    { className: 'abapw-row-main' },
                    h('span', { className: 'abapw-row-title' }, object.name),
                    h('span', { className: 'abapw-row-sub' }, h('span', { className: 'abapw-type' }, object.type), object.category ? h('span', { className: 'abapw-mono-dim' }, object.category) : null),
                  ),
                ),
              ),
            )
          : null,
      );
    }

    function MainArea({ t }) {
      const current = useWorkbench();
      if (!current.bootstrap) {
        if (current.status === 'error') return h(ErrorPane, { t, error: current.error, onRetry: () => void refresh(false) });
        return h(LoadingPane, { t });
      }
      const active = current.tabs.find((tab) => tab.id === current.activeTabId) || current.tabs[current.tabs.length - 1];
      return h(
        'div',
        { className: 'abapw-main' },
        current.tabs.length > 0 ? h(TabBar, { t }) : null,
        active
          ? h(
              React.Fragment,
              null,
              h(Breadcrumb, { t, tab: active }),
              active.kind === 'source' ? h(SourceView, { t, tab: active }) : h(DiffView, { t, tab: active }),
            )
          : h(Welcome, { t }),
      );
    }

    function TabBar({ t }) {
      const current = useWorkbench();
      return h(
        'div',
        { className: 'abapw-tabs', role: 'tablist' },
        current.tabs.map((tab) =>
          h(
            'div',
            {
              key: tab.id,
              className: 'abapw-tab',
              'data-active': tab.id === current.activeTabId ? 'true' : 'false',
              role: 'tab',
              'aria-selected': tab.id === current.activeTabId,
              onClick: () => selectTab(tab.id),
              title: tab.title,
            },
            h(Icon, { name: tab.kind === 'diff' ? 'diff' : 'file', size: 13 }),
            h('span', { className: 'abapw-tab-title' }, tab.title),
            h(
              'button',
              {
                type: 'button',
                className: 'abapw-tab-close',
                title: t('close'),
                onClick: (event) => {
                  event.stopPropagation();
                  closeTab(tab.id);
                },
              },
              h(Icon, { name: 'closeTab', size: 11 }),
            ),
          ),
        ),
      );
    }

    function Breadcrumb({ t, tab }) {
      const destination = tab.obj && tab.obj.destination ? tab.obj.destination : '';
      const kind = tab.kind === 'diff' ? t('type.diff') : t('type.source');
      return h(
        'div',
        { className: 'abapw-crumb' },
        destination ? h('span', { className: 'abapw-crumb-part' }, destination) : null,
        destination ? h(Icon, { name: 'chevron', size: 10 }) : null,
        h('span', { className: 'abapw-type' }, tab.type || 'OBJECT'),
        h(Icon, { name: 'chevron', size: 10 }),
        h('span', { className: 'abapw-crumb-current' }, tab.title),
        h('span', { className: 'abapw-spacer' }),
        h('span', { className: 'abapw-crumb-kind' }, kind),
      );
    }

    function Welcome({ t }) {
      const current = useWorkbench();
      const bootstrap = current.bootstrap;
      if (bootstrap && bootstrap.available === false) {
        return h(
          'div',
          { className: 'abapw-welcome' },
          h('div', { className: 'abapw-welcome-mark' }, h(Icon, { name: 'workbench', size: 44 })),
          h('h2', { className: 'abapw-welcome-title' }, t('empty.noSession')),
          h('p', { className: 'abapw-welcome-sub' }, t('empty.noSessionBody')),
        );
      }
      const changes = (bootstrap && bootstrap.changes) || [];
      const reads = (bootstrap && bootstrap.reads) || [];
      const destinations = (bootstrap && bootstrap.destinations) || [];
      return h(
        'div',
        { className: 'abapw-welcome' },
        h('div', { className: 'abapw-welcome-mark' }, h(Icon, { name: 'workbench', size: 44 })),
        h('h2', { className: 'abapw-welcome-title' }, t('welcome.title')),
        h('p', { className: 'abapw-welcome-sub' }, t('welcome.subtitle')),
        destinations.length === 0
          ? h('p', { className: 'abapw-welcome-hint' }, `${t('empty.destinations')} ${t('empty.destinationsBody')}`)
          : null,
        h(
          'div',
          { className: 'abapw-welcome-actions' },
          h(
            'button',
            { type: 'button', className: 'abapw-welcome-card', onClick: () => setView('changes') },
            h(Icon, { name: 'changes', size: 18 }),
            h('span', null, changes.length > 0 ? t('welcome.changes', { count: changes.length }) : t('welcome.noChanges')),
          ),
          h(
            'button',
            { type: 'button', className: 'abapw-welcome-card', onClick: () => setExplorerTab('search') },
            h(Icon, { name: 'search', size: 18 }),
            h('span', null, t('welcome.explore')),
          ),
          reads[0]
            ? h(
                'button',
                { type: 'button', className: 'abapw-welcome-card', onClick: () => openSource({ destination: reads[0].destination, uri: reads[0].uri, type: reads[0].type, name: reads[0].name }) },
                h(Icon, { name: 'file', size: 18 }),
                h('span', null, `${t('welcome.recent')} · ${reads[0].name}`),
              )
            : null,
        ),
        h('p', { className: 'abapw-welcome-hint' }, t('welcome.hint')),
      );
    }

    function SourceView({ t, tab }) {
      if (tab.status === 'loading') return h(LoadingPane, { t, label: t('editor.loading') });
      if (tab.status === 'error') return h(ErrorPane, { t, error: tab.error, onRetry: () => refreshTab(tab) });
      const source = String(tab.source || '');
      const lines = source.split('\n');
      if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'abapw-toolbar' },
          h('span', { className: 'abapw-type' }, tab.type || 'OBJECT'),
          h('span', { className: 'abapw-toolbar-title' }, tab.obj.name),
          tab.description ? h('span', { className: 'abapw-toolbar-desc' }, tab.description) : null,
          h('span', { className: 'abapw-spacer' }),
          h('span', { className: 'abapw-readonly' }, t('editor.readOnly')),
          h(
            'button',
            { type: 'button', className: 'abapw-btn', title: t('editor.compareTitle'), onClick: () => openAccessDiff(tab.obj) },
            h(Icon, { name: 'diff', size: 13 }),
            t('editor.compare'),
          ),
          h('button', { type: 'button', className: 'abapw-btn', onClick: () => void copyText(source, t) }, t('editor.copy')),
          h(
            'button',
            { type: 'button', className: 'abapw-icon-btn abapw-icon-btn-sm', title: t('editor.refresh'), onClick: () => refreshTab(tab) },
            h(Icon, { name: 'refresh', size: 13 }),
          ),
        ),
        h(VirtualList, { items: lines, renderRow: (line, index) => h(CodeLine, { number: index + 1, text: line }) }),
      );
    }

    function DiffView({ t, tab }) {
      const [mode, setMode] = React.useState('unified');
      if (tab.status === 'loading') return h(LoadingPane, { t, label: t('diff.loading') });
      if (tab.status === 'error') return h(ErrorPane, { t, error: tab.error, onRetry: () => refreshTab(tab) });
      const diff = tab.diff || {};
      const hunks = parseUnified(diff.unified);
      const rows = mode === 'side' ? buildSideRows(hunks) : buildUnifiedRows(hunks);
      const statusLabel = tab.change ? t(`diff.${tab.change.status}`) : t('type.diff');
      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'abapw-toolbar' },
          h('span', { className: cx('abapw-status-letter', tab.change ? `abapw-status-${tab.change.status}` : 'abapw-status-modified') }, tab.change ? (tab.change.status === 'created' ? 'A' : tab.change.status === 'deleted' ? 'D' : 'M') : 'Δ'),
          h('span', { className: 'abapw-toolbar-title' }, tab.obj.name),
          h('span', { className: 'abapw-type' }, tab.type || 'OBJECT'),
          h('span', { className: 'abapw-readonly' }, statusLabel),
          tab.change ? h('span', { className: 'abapw-tag' }, String(tab.change.tool || 'adt').replace(/^adt_object_/, '')) : null,
          tab.change && tab.change.transport ? h('span', { className: 'abapw-tag' }, t('diff.transport', { number: tab.change.transport })) : null,
          tab.change && tab.change.activated === true ? h('span', { className: 'abapw-tag' }, t('diff.activated')) : null,
          tab.change && tab.change.persisted === false ? h('span', { className: 'abapw-tag abapw-tag-error' }, t('diff.notPersisted')) : null,
          h('span', { className: 'abapw-spacer' }),
          h('span', { className: 'abapw-add' }, `+${diff.added || 0}`),
          h('span', { className: 'abapw-del' }, `-${diff.removed || 0}`),
          h(
            'div',
            { className: 'abapw-seg abapw-seg-compact' },
            h('button', { type: 'button', className: 'abapw-seg-btn', 'data-active': mode === 'unified' ? 'true' : 'false', onClick: () => setMode('unified') }, t('diff.unified')),
            h('button', { type: 'button', className: 'abapw-seg-btn', 'data-active': mode === 'side' ? 'true' : 'false', onClick: () => setMode('side') }, t('diff.side')),
          ),
          h('button', { type: 'button', className: 'abapw-btn', onClick: () => void copyText(diff.unified || '', t) }, t('copy.diff')),
        ),
        diff.note ? h('div', { className: 'abapw-note' }, diff.note) : null,
        mode === 'side'
          ? h(
              'div',
              { className: 'abapw-sbs-head' },
              h('span', null, tab.change ? t('diff.before') : (diff.labels && diff.labels.before) || t('diff.active')),
              h('span', null, tab.change ? t('diff.after') : (diff.labels && diff.labels.after) || t('diff.saved')),
            )
          : null,
        hunks.length === 0
          ? h(EmptyBlock, { title: t('diff.empty'), body: '', icon: 'diff' })
          : h(VirtualList, {
              items: rows,
              rowHeight: 21,
              renderRow: (row, index) => (mode === 'side' ? renderSideRow(row, index, t) : renderUnifiedRow(row, index, t)),
            }),
      );
    }

    function renderUnifiedRow(row, index, t) {
      if (row.kind === 'hunk') return h('div', { className: 'abapw-hunk' }, row.text);
      const kind = row.kind === 'add' ? 'abapw-dadd' : row.kind === 'del' ? 'abapw-ddel' : '';
      return h(
        'div',
        { className: cx('abapw-drow', kind), style: { height: '21px' } },
        h('span', { className: 'abapw-dgutter' }, row.oldNo === undefined ? '' : String(row.oldNo)),
        h('span', { className: 'abapw-dgutter' }, row.newNo === undefined ? '' : String(row.newNo)),
        h('span', { className: 'abapw-dmark' }, row.kind === 'add' ? '+' : row.kind === 'del' ? '-' : ' '),
        h('span', { className: 'abapw-text' }, highlightAbap(row.text)),
      );
    }

    function renderSideRow(row, index, t) {
      if (row.kind === 'hunk') return h('div', { className: 'abapw-hunk' }, row.text);
      return h(
        'div',
        { className: 'abapw-sbs-row' },
        renderSideCell(row.left, 'left'),
        renderSideCell(row.right, 'right'),
      );
    }

    function renderSideCell(row, side) {
      if (!row) return h('div', { className: 'abapw-sbs-cell abapw-sbs-empty' }, h('span', { className: 'abapw-dgutter' }, ''), h('span', { className: 'abapw-text' }, ''));
      const kind = row.kind === 'add' ? 'abapw-dadd' : row.kind === 'del' ? 'abapw-ddel' : '';
      const number = side === 'left' ? row.oldNo : row.newNo;
      return h(
        'div',
        { className: cx('abapw-sbs-cell', kind) },
        h('span', { className: 'abapw-dgutter' }, number === undefined ? '' : String(number)),
        h('span', { className: 'abapw-text' }, highlightAbap(row.text)),
      );
    }

    function StatusBar({ t }) {
      const current = useWorkbench();
      const destination = current.bootstrap && current.bootstrap.destinations
        ? current.bootstrap.destinations.find((entry) => entry.name === current.destination)
        : undefined;
      const active = current.tabs.find((tab) => tab.id === current.activeTabId) || current.tabs[current.tabs.length - 1];
      let lineCount = null;
      if (active && active.kind === 'source' && active.source !== undefined) {
        const lines = String(active.source).split('\n');
        if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
        lineCount = lines.length;
      }
      return h(
        'footer',
        { className: 'abapw-status' },
        h('span', { className: 'abapw-status-item' }, h(Icon, { name: 'abap', size: 13 }), 'ABAP'),
        destination ? h('span', { className: 'abapw-status-item' }, destination.name, destination.mock ? h('span', { className: 'abapw-tag' }, t('status.demo')) : null) : null,
        h('span', { className: 'abapw-status-item' }, current.status === 'ready' ? t('status.connected') : t('status.offline')),
        h('span', { className: 'abapw-spacer' }),
        active && active.kind === 'source' && lineCount !== null ? h('span', { className: 'abapw-status-item' }, t('status.lines', { count: lineCount })) : null,
        h('span', { className: 'abapw-status-item' }, t('status.tabs', { count: current.tabs.length })),
        current.lastRefresh ? h('span', { className: 'abapw-status-item' }, formatTime(new Date(current.lastRefresh).toISOString())) : null,
      );
    }

    function Toast({ toast }) {
      return h('div', { className: cx('abapw-toast', toast.kind === 'error' && 'abapw-toast-error') }, toast.message);
    }

    function LoadingPane({ t, label }) {
      return h(
        'div',
        { className: 'abapw-center-pane' },
        h('div', { className: 'abapw-spinner' }),
        h('div', { className: 'abapw-muted' }, label || t('loading')),
      );
    }

    function ErrorPane({ t, error, onRetry }) {
      return h(
        'div',
        { className: 'abapw-center-pane' },
        h('div', { className: 'abapw-error-title' }, t('error.title')),
        h('div', { className: 'abapw-error-body' }, String(error || '')),
        h('button', { type: 'button', className: 'abapw-btn', onClick: onRetry }, t('error.retry')),
      );
    }

    function EmptyBlock({ title, body, icon }) {
      return h(
        'div',
        { className: 'abapw-empty' },
        h(Icon, { name: icon || 'info', size: 26 }),
        h('div', { className: 'abapw-empty-title' }, title),
        body ? h('div', { className: 'abapw-empty-body' }, body) : null,
      );
    }

    // ------------------------------------------------------------------- CSS

    const WORKBENCH_CSS = `
.abapw-root{position:absolute;left:0;right:0;bottom:0;top:var(--dsh-frame-top-clearance,0px);z-index:1;display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,"Noto Sans SC",sans-serif;font-size:13px;line-height:1.45;overflow:hidden;-webkit-app-region:no-drag}
.abapw-pane{position:relative;inset:auto;top:auto;left:auto;right:auto;bottom:auto;z-index:auto;flex:1 1 auto;width:100%;height:100%;min-height:0;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base);overflow:hidden}
.abapw-pane .abapw-body{flex:1 1 auto;min-height:0;display:flex}
.abapw-pane .abapw-side{flex:0 0 clamp(160px,32%,240px);width:clamp(160px,32%,240px)}
.abapw-pane .abapw-activity{flex:0 0 40px;width:40px}
.abapw-pane .abapw-act{width:34px;height:34px}
.abapw-pane .abapw-status{flex:0 0 22px;height:22px;gap:9px;overflow:hidden}
.abapw-side-head-actions{display:flex;align-items:center;gap:2px;flex:0 0 auto}
.abapw-root *{box-sizing:border-box}
.abapw-root:focus{outline:none}
.abapw-root button{font:inherit;color:inherit}
.abapw-root button,.abapw-root input,.abapw-root select,.abapw-root textarea{-webkit-app-region:no-drag}
.abapw-logo{display:flex;align-items:center;justify-content:center;width:23px;height:23px;border-radius:7px;background:linear-gradient(135deg,#38bdf8,#22c55e);color:#062033;font-size:9px;font-weight:800;letter-spacing:-.3px;flex:0 0 auto}
.abapw-spacer{flex:1 1 auto;min-width:0}
.abapw-conn{display:flex;align-items:center;gap:6px;height:24px;padding:0 8px;border-radius:6px;background:color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent);font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.abapw-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-idle-primary);flex:0 0 auto}
.abapw-dot-ok{background:var(--dsw-alias-state-success-primary)}
.abapw-dot-warn{background:var(--dsw-alias-state-warn-primary)}
.abapw-tag{display:inline-flex;align-items:center;height:17px;padding:0 5px;border-radius:4px;background:color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);color:var(--dsw-alias-brand-primary);font-size:10px;font-weight:600;white-space:nowrap}
.abapw-tag-error{background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent);color:var(--dsw-alias-state-error-primary)}
.abapw-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:0 0 auto}
.abapw-icon-btn:hover{background:color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);color:var(--dsw-alias-label-primary)}
.abapw-icon-btn-sm{width:22px;height:22px}
.abapw-body{flex:1 1 auto;min-height:0;display:flex}
.abapw-activity{flex:0 0 46px;width:46px;display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 0;background:var(--dsw-specific-sidebar-fill);border-right:1px solid var(--dsw-alias-border-l1)}
.abapw-act{position:relative;display:flex;align-items:center;justify-content:center;width:36px;height:36px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.abapw-act:hover{color:var(--dsw-alias-label-primary);background:color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent)}
.abapw-act[data-active="true"]{color:var(--dsw-alias-label-primary);background:color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, transparent)}
.abapw-act[data-active="true"]:before{content:"";position:absolute;left:-5px;top:8px;bottom:8px;width:2px;border-radius:2px;background:var(--dsw-alias-brand-primary)}
.abapw-act-muted{color:var(--dsw-alias-state-idle-primary)}
.abapw-act-badge{position:absolute;top:1px;right:1px;min-width:14px;height:14px;padding:0 3px;border-radius:7px;background:var(--dsw-alias-brand-primary);color:#fff;font-size:9px;font-weight:700;line-height:14px;text-align:center}
.abapw-side{flex:0 0 286px;width:286px;display:flex;flex-direction:column;min-height:0;background:var(--dsw-alias-bg-layer-1);border-right:1px solid var(--dsw-alias-border-l1)}
.abapw-side-head{flex:0 0 36px;height:36px;display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 12px;font-size:10.5px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.abapw-side-body{flex:1 1 auto;min-height:0;overflow:auto;padding:0 0 12px}
.abapw-side-tools{display:flex;flex-direction:column;gap:6px;padding:0 10px 8px}
.abapw-search-tools{flex-direction:row;align-items:center}
.abapw-search-tools .abapw-input{flex:1 1 auto;min-width:0}
.abapw-select{height:28px;width:100%;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:0 6px;outline:none}
.abapw-select:focus{border-color:var(--dsw-alias-brand-primary)}
.abapw-input{height:28px;width:100%;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:0 8px;outline:none}
.abapw-input:focus{border-color:var(--dsw-alias-brand-primary)}
.abapw-filter{margin:0 10px;width:calc(100% - 20px)}
.abapw-seg{display:flex;align-items:center;gap:2px;padding:2px;border-radius:7px;background:color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent)}
.abapw-seg-compact{flex:0 0 auto}
.abapw-seg-btn{flex:1 1 auto;height:22px;padding:0 8px;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap}
.abapw-seg-btn[data-active="true"]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-shadow:0 1px 2px rgba(0,0,0,.12)}
.abapw-btn{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap}
.abapw-btn:hover{color:var(--dsw-alias-label-primary);background:color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent)}
.abapw-btn:disabled{opacity:.5;cursor:default}
.abapw-btn-primary{background:var(--dsw-alias-brand-primary);border-color:transparent;color:#fff}
.abapw-btn-primary:hover{background:color-mix(in srgb, var(--dsw-alias-brand-primary) 88%, #000);color:#fff}
.abapw-list{display:flex;flex-direction:column;padding:2px 0}
.abapw-crosslink{display:flex;align-items:center;gap:6px;width:100%;padding:7px 12px;border:0;border-top:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:600;cursor:pointer;text-align:left}
.abapw-crosslink:hover{background:color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent);color:var(--dsw-alias-label-primary)}
.abapw-crosslink-count{margin-left:auto;display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent);color:var(--dsw-alias-brand-primary);font-size:9.5px;font-weight:700}
.abapw-tree{display:flex;flex-direction:column;padding:2px 0 10px}
.abapw-tree-row{display:flex;align-items:center;gap:5px;width:100%;min-height:24px;padding:3px 8px;border:0;background:transparent;color:var(--dsw-alias-label-primary);font-size:11.5px;line-height:1.3;text-align:left;cursor:pointer;white-space:nowrap;overflow:hidden}
.abapw-tree-row:hover{background:color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent)}
.abapw-tree-line{display:flex;align-items:center;width:100%}
.abapw-tree-line .abapw-tree-row{flex:1 1 auto;width:auto;min-width:0}
.abapw-star{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin-right:4px;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;opacity:0;flex:0 0 auto}
.abapw-tree-line:hover .abapw-star,.abapw-star[data-fav="true"]{opacity:1}
.abapw-star[data-fav="true"]{color:var(--dsw-alias-state-warn-primary)}
.abapw-star:hover{background:color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);color:var(--dsw-alias-label-primary)}
.abapw-tree-filter{display:flex;align-items:center;gap:6px;padding:0 10px 6px}
.abapw-tree-filter-label{font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.abapw-tree-filter .abapw-select{height:24px;font-size:11px;flex:1 1 auto;min-width:0}
.abapw-tree-cap-hint{padding:0 10px 6px;font-size:9.5px;line-height:1.4}
.abapw-tree-chevron{display:inline-flex;align-items:center;justify-content:center;width:12px;flex:0 0 12px;color:var(--dsw-alias-label-secondary);transition:transform .12s ease}
.abapw-tree-chevron[data-expanded="true"]{transform:rotate(90deg)}
.abapw-tree-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.abapw-tree-count{flex:0 0 auto;color:color-mix(in srgb, var(--dsw-alias-label-secondary) 75%, transparent);font-size:9.5px;font-variant-numeric:tabular-nums}
.abapw-tree-count-error{color:var(--dsw-alias-state-error-primary);font-weight:700}
.abapw-tree-object .abapw-tree-label{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px}
.abapw-tree-muted{padding:4px 12px 6px 34px;color:var(--dsw-alias-label-secondary);font-size:10.5px;line-height:1.45}
.abapw-tree-error{margin:2px 10px 4px 34px;padding:4px 7px;border-radius:5px;background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);color:var(--dsw-alias-state-error-primary);font-size:10px;word-break:break-word}
.abapw-row{display:flex;align-items:flex-start;gap:8px;width:100%;padding:6px 10px 6px 12px;border:0;border-left:2px solid transparent;background:transparent;text-align:left;cursor:pointer;color:inherit}
.abapw-row:hover{background:color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent)}
.abapw-row-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 auto}
.abapw-row-title{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.abapw-row-sub{display:flex;align-items:center;gap:5px;min-width:0;font-size:10.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.abapw-row-time{font-size:10px;color:var(--dsw-alias-label-secondary);flex:0 0 auto;padding-top:1px}
.abapw-row-stats{display:flex;gap:5px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px;flex:0 0 auto;padding-top:1px}
.abapw-change-row{align-items:flex-start}
.abapw-status-letter{display:inline-flex;align-items:center;justify-content:center;width:17px;height:17px;border-radius:4px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10px;font-weight:700;flex:0 0 auto;margin-top:1px}
.abapw-status-modified{background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 16%, transparent);color:var(--dsw-alias-state-warn-primary)}
.abapw-status-created{background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent);color:var(--dsw-alias-state-success-primary)}
.abapw-status-deleted{background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 15%, transparent);color:var(--dsw-alias-state-error-primary)}
.abapw-type{display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:4px;border:1px solid var(--dsw-alias-border-l1);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:9.5px;font-weight:600;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.abapw-sep{opacity:.5}
.abapw-ellipsis{overflow:hidden;text-overflow:ellipsis;min-width:0}
.abapw-mono-dim{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10px;color:var(--dsw-alias-label-secondary);opacity:.85}
.abapw-main{flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base)}
.abapw-tabs{flex:0 0 36px;height:36px;display:flex;align-items:stretch;background:var(--dsw-alias-bg-layer-1);border-bottom:1px solid var(--dsw-alias-border-l1);overflow-x:auto;overflow-y:hidden}
.abapw-tab{position:relative;display:flex;align-items:center;gap:6px;min-width:0;max-width:230px;padding:0 6px 0 11px;border-right:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:12px;cursor:pointer;user-select:none}
.abapw-tab[data-active="true"]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.abapw-tab[data-active="true"]:before{content:"";position:absolute;left:0;right:0;top:0;height:1.5px;background:var(--dsw-alias-brand-primary)}
.abapw-tab-title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.abapw-tab-close{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;opacity:0;flex:0 0 auto}
.abapw-tab:hover .abapw-tab-close,.abapw-tab[data-active="true"] .abapw-tab-close{opacity:1}
.abapw-tab-close:hover{background:color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent)}
.abapw-crumb{flex:0 0 28px;height:28px;display:flex;align-items:center;gap:5px;padding:0 12px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden}
.abapw-crumb-part{overflow:hidden;text-overflow:ellipsis}
.abapw-crumb-current{color:var(--dsw-alias-label-primary);font-weight:600;overflow:hidden;text-overflow:ellipsis}
.abapw-crumb-kind{font-size:10px;text-transform:uppercase;letter-spacing:.06em;opacity:.7}
.abapw-toolbar{flex:0 0 38px;height:38px;display:flex;align-items:center;gap:7px;padding:0 10px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);overflow:hidden}
.abapw-toolbar-title{font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.abapw-toolbar-desc{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:26vw}
.abapw-readonly{font-size:10.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.abapw-scroll{flex:1 1 auto;min-height:0;overflow:auto;position:relative;background:var(--dsw-alias-bg-base)}
.abapw-vlist{position:relative;min-width:100%}
.abapw-vrow{display:flex;align-items:stretch}
.abapw-line{display:flex;width:max-content;min-width:100%;align-items:stretch;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:12px;line-height:20px;tab-size:4}
.abapw-gutter{flex:0 0 54px;width:54px;padding:0 12px 0 0;text-align:right;color:color-mix(in srgb, var(--dsw-alias-label-secondary) 55%, transparent);user-select:none;position:sticky;left:0;background:var(--dsw-alias-bg-base);z-index:1}
.abapw-text{white-space:pre;padding-right:24px;flex:0 0 auto;min-width:0}
.abapw-kw{color:var(--dsw-alias-brand-primary);font-weight:600}
.abapw-str{color:var(--dsw-alias-state-success-primary)}
.abapw-com{color:color-mix(in srgb, var(--dsw-alias-label-secondary) 80%, transparent);font-style:italic}
.abapw-num{color:var(--dsw-alias-state-warn-primary)}
.abapw-drow{display:flex;width:max-content;min-width:100%;align-items:stretch;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:12px;line-height:21px;tab-size:4}
.abapw-drow .abapw-text{line-height:21px}
.abapw-dgutter{flex:0 0 46px;width:46px;padding:0 8px 0 0;text-align:right;color:color-mix(in srgb, var(--dsw-alias-label-secondary) 55%, transparent);user-select:none;position:sticky;background:inherit;z-index:1}
.abapw-drow .abapw-dgutter:first-child{left:0}
.abapw-drow .abapw-dgutter:nth-child(2){left:46px}
.abapw-dmark{flex:0 0 18px;width:18px;text-align:center;user-select:none;color:var(--dsw-alias-label-secondary)}
.abapw-dadd{background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 13%, var(--dsw-alias-bg-base))}
.abapw-ddel{background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, var(--dsw-alias-bg-base))}
.abapw-hunk{height:21px;display:flex;align-items:center;padding:0 12px;background:color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-base));color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px;position:sticky;top:0;z-index:2}
.abapw-sbs-row{display:grid;grid-template-columns:1fr 1fr;width:100%;min-width:max(980px,100%);height:21px}
.abapw-sbs-head{flex:0 0 22px;height:22px;display:grid;grid-template-columns:1fr 1fr;min-width:max(980px,100%);border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.abapw-sbs-head>span{display:flex;align-items:center;padding:0 10px;border-right:1px solid var(--dsw-alias-border-l1)}
.abapw-sbs-cell{display:flex;align-items:stretch;min-width:0;overflow:hidden;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:12px;line-height:21px;tab-size:4;border-right:1px solid var(--dsw-alias-border-l1)}
.abapw-sbs-cell .abapw-dgutter{position:static;flex:0 0 42px;width:42px}
.abapw-sbs-cell .abapw-text{overflow:hidden;text-overflow:clip;padding-right:10px}
.abapw-sbs-empty{background:repeating-linear-gradient(135deg,transparent 0 5px,color-mix(in srgb, var(--dsw-alias-label-secondary) 5%, transparent) 5px 10px)}
.abapw-add{color:var(--dsw-alias-state-success-primary);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;font-weight:600}
.abapw-del{color:var(--dsw-alias-state-error-primary);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;font-weight:600}
.abapw-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:26px 18px;text-align:center;color:var(--dsw-alias-label-secondary)}
.abapw-empty-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.abapw-empty-body{font-size:11px;line-height:1.5;max-width:32em}
.abapw-error-inline{margin:0 10px 6px;padding:6px 8px;border-radius:6px;background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);color:var(--dsw-alias-state-error-primary);font-size:11px;word-break:break-word}
.abapw-note{margin:0 10px 6px;padding:5px 8px;border-radius:6px;background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent);color:var(--dsw-alias-label-secondary);font-size:11px}
.abapw-welcome{flex:1 1 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:32px;text-align:center;color:var(--dsw-alias-label-secondary)}
.abapw-welcome-mark{display:flex;align-items:center;justify-content:center;width:78px;height:78px;border-radius:20px;background:color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);color:var(--dsw-alias-brand-primary)}
.abapw-welcome-title{margin:6px 0 0;font-size:20px;font-weight:750;color:var(--dsw-alias-label-primary)}
.abapw-welcome-sub{margin:0;font-size:12px;max-width:44em}
.abapw-welcome-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:8px}
.abapw-welcome-card{display:flex;align-items:center;gap:8px;padding:10px 13px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;cursor:pointer;max-width:280px}
.abapw-welcome-card:hover{border-color:color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-border-l1));background:color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, var(--dsw-alias-bg-layer-1))}
.abapw-welcome-hint{margin:4px 0 0;font-size:10.5px;opacity:.75}
.abapw-center-pane{flex:1 1 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;color:var(--dsw-alias-label-secondary);text-align:center}
.abapw-spinner{width:22px;height:22px;border-radius:50%;border:2px solid color-mix(in srgb, var(--dsw-alias-label-secondary) 25%, transparent);border-top-color:var(--dsw-alias-brand-primary);animation:abapw-spin .8s linear infinite}
@keyframes abapw-spin{to{transform:rotate(360deg)}}
.abapw-status{flex:0 0 24px;height:24px;display:flex;align-items:center;gap:12px;padding:0 10px;background:var(--dsw-specific-sidebar-fill);border-top:1px solid var(--dsw-alias-border-l1);font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.abapw-status-item{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.abapw-muted{font-size:11.5px}
.abapw-toast{position:absolute;right:14px;bottom:32px;z-index:3;max-width:min(420px,70vw);padding:8px 12px;border-radius:8px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);box-shadow:0 8px 24px rgba(0,0,0,.22);font-size:12px;color:var(--dsw-alias-label-primary)}
.abapw-toast-error{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.abapw-error-title{font-size:14px;font-weight:700;color:var(--dsw-alias-state-error-primary)}
.abapw-error-body{font-size:11.5px;max-width:42em;word-break:break-word}
`;

    // ------------------------------------------------------------------ apply

    const TAB_ID = 'abap-workbench';
    const TAB_KIND = 'abap-workbench';

    /**
     * Guide card glyph for the right sidebar's "开始" page. `IconProps` only
     * guarantees `size`; the workbench artwork ignores the rest.
     */
    function WorkbenchGlyph(props) {
      return h(Icon, { name: 'workbench', size: props && props.size ? props.size : 18 });
    }

    function apply(ctx) {
      runtime.ctx = ctx;
      const t = ctx.locale.bind(NS);

      ctx.effect(() => ctx.locale.register(NS, { en: DICT.en, zh: DICT.zh }), 'abap-workbench: dictionaries');

      // Entry point: the right sidebar's empty "开始" page lists one card per
      // page type; this places the Workbench beside Workspace/Browser/Terminal.
      // The session header intentionally has no Workbench button.
      ctx.effect(
        () =>
          ctx.sidebarRightTabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            priority: 'extension',
            title: () => t('title'),
            // The right sidebar's empty "开始" page lists one card per page
            // type; this places the Workbench beside Workspace/Browser/Terminal.
            guide: [
              {
                id: TAB_ID,
                order: 40,
                title: () => t('title'),
                description: () => t('subtitle'),
                icon: WorkbenchGlyph,
              },
            ],
          }),
        'abap-workbench: tab type',
      );

      ctx.effect(
        () =>
          ctx.slots.inject('sidebar.right.pane.tab', () =>
            ctx.slots.register(
              {
                name: 'sidebar.right.pane.tab',
                key: TAB_ID,
                locale: NS,
              },
              WorkbenchPane,
            ),
          ),
        'abap-workbench: right-sidebar pane body',
      );
    }

    return { apply, inject: ['slots', 'locale', 'sidebarRightTabs'] };
  },
});
