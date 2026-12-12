/* Keep the live tool form mounted while a focused editor manages its own draft. */
const ToolkitWorkspace = (() => {
  const shell = document.getElementById('focused-app-shell');
  const directory = document.getElementById('tool-directory');
  const workspace = document.getElementById('focused-workspace');
  const backdrop = document.getElementById('focused-backdrop');
  const header = document.getElementById('focused-workspace-header');
  const title = document.getElementById('focused-title');
  const context = document.getElementById('focused-workspace-context');
  const slot = document.getElementById('focused-content-slot');
  const toolForm = document.getElementById('content');
  const notice = document.getElementById('update-notice');
  const focusable = 'a[href],area[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex],[contenteditable=true]';
  const equipment = ['equipment-quickstart', 'freshman-equipment', 'equipment-patcher', 'equipment-mapper', 'equipment-reset'];
  const categories = [
    { id: 'equipment', title: 'Equipment', ids: equipment },
    { id: 'players', title: 'Players', ids: ['real-players', 'player-dna', 'jersey-renumber', 'commentary-id', 'nil-toggle'] },
    { id: 'teams', title: 'Teams & Dynasty', ids: ['roster-generator', 'team-boost', 'dealbreaker-fixer', 'automatic-force-win'] }
  ];
  const tasks = {
    'equipment-quickstart': ['Refresh Player Equipment', 'Create realistic outfits using your saved setup.'],
    'freshman-equipment': ['Build Player Outfits', 'Choose who receives outfits and which players provide donor gear.'],
    'equipment-patcher': ['Clean Up Player Equipment', 'Choose the fixes you want to run.'],
    'equipment-mapper': ['Change Specific Equipment', 'Choose an item and the players it should affect.'],
    'equipment-reset': ['Reset Equipment', 'Clean up selected mods or restore every outfit to base-game gear.'],
    'real-players': ['Import Real Players', 'Review missing players before adding them to your Year 0 dynasty.'],
    'roster-generator': ['Create Fictional Rosters', 'Choose teams and set their roster strength and player mix.'],
    'player-dna': ['Update Player Body Types & Animations', 'Choose which player appearances and movements to update.'],
    'jersey-renumber': ['Assign Jersey Numbers', 'Choose numbering rules and review who will change.'],
    'commentary-id': ['Match Player Names for Commentary', 'Review uncertain name matches before applying.'],
    'nil-toggle': ['Set Player NIL Flags', 'Choose which players need their NIL flag turned on or off.'],
    'team-boost': ['Adjust Player Ratings', 'Choose the players, ratings, and size of the adjustment.'],
    'dealbreaker-fixer': ['Adjust Player Dealbreakers', 'Choose the mix and protect existing values you want to keep.'],
    'automatic-force-win': ['Set Force Wins', 'Choose the games and how the Toolkit evaluates them.']
  };
  const cardDescriptions = {
    'equipment-quickstart': 'Refresh outfits with a ready-to-use setup.',
    'freshman-equipment': 'Build new outfits using donor players and equipment pools.',
    'equipment-patcher': 'Fix equipment clashes and clean up gear.',
    'equipment-mapper': 'Replace, remove, or assign a specific item.',
    'equipment-reset': 'Remove selected mods or restore base-game outfits.',
    'real-players': 'Import missing players from a Crew roster update.',
    'player-dna': 'Update body types and animations.',
    'jersey-renumber': 'Assign jersey numbers using roster rules and team traditions.',
    'commentary-id': 'Match player names to the commentary audio.',
    'nil-toggle': 'Turn the in-game NIL flag on or off for selected players.',
    'roster-generator': 'Create fictional players for selected teams.',
    'team-boost': 'Raise or lower selected player ratings.',
    'dealbreaker-fixer': 'Update transfer dealbreakers for eligible players.',
    'automatic-force-win': 'Review matchup suggestions and assign force wins.'
  };
  let activeTool = null, editor = null, navigateTo, returnPage = 'tools';
  let toolLauncher, selectedCategory = 'equipment';

  function renderDirectory(tools) {
    const visibleTools = tools.filter(tool => !tool.hidden);
    const assigned = new Set(categories.flatMap(category => category.ids));
    const groups = categories.map(category => ({
      ...category,
      tools: [...category.ids.map(id => visibleTools.find(tool => tool.id === id)).filter(Boolean),
        ...visibleTools.filter(tool => !assigned.has(tool.id) && category.id === (tool.category === 'appearance' ? 'players' : 'teams'))]
    }));
    directory.innerHTML = `<div class="focused-directory-inner">
      <div data-tools-loading hidden></div>
      <header class="focused-directory-heading">
        <div class="focused-directory-title">
          <h1 tabindex="-1">Tools</h1>
          <div class="focused-directory-team" data-tools-team hidden>
            <span class="focused-directory-crest"><img data-team-logo width="34" height="34" alt=""></span>
            <span data-tools-team-name></span>
          </div>
        </div>
        <button type="button" class="button secondary" data-open-installed-mods>Installed Mods</button>
      </header>
      <div class="focused-directory-tabs" role="tablist" aria-label="Tool categories">
        ${groups.map(group => `<button type="button" id="tools-tab-${group.id}" role="tab" aria-controls="tools-panel-${group.id}" data-tool-group="${group.id}">${group.title}</button>`).join('')}
      </div>
      ${groups.map(group => `<section class="focused-directory-grid" id="tools-panel-${group.id}" role="tabpanel" aria-labelledby="tools-tab-${group.id}">
        ${group.tools.map(tool => {
          const available = tool.status === 'available';
          return `<button type="button" class="focused-tool-card" data-page="${escapeHtml(tool.id)}" aria-labelledby="directory-tool-${escapeHtml(tool.id)}" aria-describedby="directory-help-${escapeHtml(tool.id)}${available ? '' : ` directory-action-${escapeHtml(tool.id)}`}">
            <span class="focused-card-icon" aria-hidden="true">${toolIcon(tool.icon)}</span>
            <span class="focused-card-copy">
              <strong id="directory-tool-${escapeHtml(tool.id)}">${escapeHtml(tool.name)}</strong>
              <span class="focused-card-description" id="directory-help-${escapeHtml(tool.id)}">${escapeHtml(available ? cardDescriptions[tool.id] || tool.description : tool.description)}</span>
              ${available ? '' : `<span class="focused-card-status" id="directory-action-${escapeHtml(tool.id)}">Unavailable · View Reason</span>`}
            </span>
          </button>`;
        }).join('')}
      </section>`).join('')}
    </div>`;
    selectCategory(selectedCategory);
  }

  function selectCategory(id, focus = false) {
    selectedCategory = id;
    for (const button of directory.querySelectorAll('[data-tool-group]')) {
      const selected = button.dataset.toolGroup === id;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      document.getElementById(button.getAttribute('aria-controls')).hidden = !selected;
      if (selected && focus) button.focus();
    }
  }

  function confirmEquipmentCategory() {
    if (activeTool || directory.hidden || selectedCategory !== 'equipment' || ToolkitTutorial.active()) return;
    if (typeof confirmEquipmentDirectory === 'function') confirmEquipmentDirectory();
  }

  function sync({ page, tool, navigate, save }) {
    navigateTo = navigate;
    directory.hidden = !tool && page !== 'tools';
    for (const link of document.querySelectorAll('#tool-navigation button')) {
      const selected = link.dataset.page === (tool || page === 'season-lines' ? 'tools' : page === 'saved-review' ? 'history' : page);
      if (selected) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }

    if (!tool) {
      const previous = activeTool;
      activeTool = null;
      if (!workspace.hidden) {
        workspace.hidden = true;
        backdrop.hidden = true;
        shell.inert = false;
        notice.inert = false;
        directory.after(toolForm);
        document.body.classList.remove('focused-workspace-open');
      }
      toolForm.hidden = page === 'tools';
      if (previous) {
        requestAnimationFrame(() => {
          if (activeTool) return;
          if (page !== 'tools' && toolForm.contains(document.activeElement) && visible(document.activeElement)) {
            toolLauncher = null;
            return;
          }
          const replacement = page === 'tools'
            ? directory.querySelector(`[data-page="${CSS.escape(previous.id)}"]`)
            : toolForm.querySelector(`[data-open-tool="${CSS.escape(previous.id)}"]`);
          const nav = document.querySelector('#tool-navigation [aria-current="page"]');
          [toolLauncher, replacement, nav].find(node => node?.isConnected && visible(node))?.focus({ preventScroll: true });
          toolLauncher = null;
        });
      }
      return;
    }

    const changedTool = activeTool?.id !== tool.id;
    if (!activeTool) toolLauncher = document.activeElement;
    activeTool = tool;
    workspace.dataset.tool = tool.id;
    title.textContent = tool.name;
    header.querySelector('.focused-workspace-icon').innerHTML = toolIcon(tool.icon);
    header.querySelector('[data-focused-close]').setAttribute('aria-label', `Close ${tool.name}`);
    updateContext(save);
    toolForm.hidden = Boolean(editor);
    if (toolForm.parentElement !== slot) slot.append(toolForm);
    if (workspace.hidden) {
      shell.inert = true;
      notice.inert = true;
      backdrop.hidden = false;
      workspace.hidden = false;
      document.body.classList.add('focused-workspace-open');
      bindModelHelp(workspace);
    }
    if (changedTool) {
      scrollToStart();
      title.focus({ preventScroll: true });
    }
  }

  function updateContext(save) {
    if (!activeTool) return;
    const installed = activeTool.id !== 'equipment-reset' && equipment.includes(activeTool.id) && typeof installedEquipmentSourceNames === 'function'
      ? installedEquipmentSourceNames()
      : [];
    context.textContent = installed.length ? `Using ${installed.join(' + ')}` : save?.name ?? '';
    context.title = context.textContent;
  }

  function noteNavigation(from, to) {
    if (!activeTool && to !== from) returnPage = from;
  }

  function scrollToStart() {
    toolForm.scrollTop = 0;
    workspace.dispatchEvent(new Event('toolkit-hide-help', { bubbles: true }));
    if (!activeTool) window.scrollTo({ top: 0 });
  }

  function closeTool() {
    if (!activeTool || workspace.querySelector('[data-focused-close]')?.disabled) return;
    navigateTo?.(returnPage === 'saved-review' ? 'history' : returnPage || 'tools');
  }

  function bindEditor(dialog) {
    const showModal = dialog.showModal.bind(dialog);
    const show = dialog.show.bind(dialog);
    const close = dialog.close.bind(dialog);
    let restore;
    dialog.showModal = () => {
      if (!activeTool || editor) return showModal();
      const label = dialog.getAttribute('aria-labelledby');
      const description = dialog.getAttribute('aria-describedby');
      const opener = document.activeElement;
      const top = toolForm.scrollTop;
      const left = toolForm.scrollLeft;
      restore = () => {
        editor = null;
        dialog.classList.remove('focused-inline-editor');
        header.hidden = false;
        toolForm.hidden = false;
        workspace.setAttribute('aria-labelledby', title.id);
        workspace.removeAttribute('aria-describedby');
        toolForm.scrollTop = top;
        toolForm.scrollLeft = left;
        if (opener?.isConnected && visible(opener)) opener.focus({ preventScroll: true });
        else {
          const heading = toolForm.querySelector('.has-focused-review:not([hidden]) .dedicated-preview-header h2');
          (heading && visible(heading) ? heading : title).focus({ preventScroll: true });
        }
      };
      dialog.classList.add('focused-inline-editor');
      dialog.setAttribute('role', 'presentation');
      dialog.removeAttribute('aria-labelledby');
      dialog.removeAttribute('aria-describedby');
      workspace.setAttribute('aria-labelledby', label || title.id);
      if (description) workspace.setAttribute('aria-describedby', description);
      editor = dialog;
      header.hidden = true;
      toolForm.hidden = true;
      workspace.append(dialog);
      show();
      const initial = dialog.querySelector('[autofocus]') ?? dialog.querySelector('.configuration-header h2');
      if (initial && !initial.hasAttribute('tabindex')) initial.tabIndex = -1;
      initial?.focus({ preventScroll: true });
    };
    dialog.close = value => {
      close(value);
      restore?.();
      restore = undefined;
    };
  }

  function visible(node) {
    return Boolean(node.getClientRects().length && getComputedStyle(node).visibility === 'visible' && !node.closest('[inert]'));
  }

  function tabStops() {
    const nodes = [...workspace.querySelectorAll(focusable)].filter(node => node.tabIndex >= 0 && !node.matches(':disabled') && visible(node));
    return nodes.filter(node => {
      if (node.type !== 'radio' || !node.name) return true;
      const group = nodes.filter(other => other.type === 'radio' && other.name === node.name && other.form === node.form);
      return (group.find(other => other.checked) || group[0]) === node;
    });
  }

  workspace.addEventListener('click', event => {
    if (event.target.closest('[data-focused-close]')) closeTool();
  });

  document.addEventListener('keydown', event => {
    if (!activeTool || event.defaultPrevented || document.querySelector('dialog[open]:not(.focused-inline-editor)')) return;
    if (event.key === 'Escape' && workspace.querySelector(':popover-open')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (editor) {
        if (editor.dispatchEvent(new Event('cancel', { cancelable: true }))) editor.closeEditor();
      } else closeTool();
    }
    if (event.key !== 'Tab') return;
    const stops = tabStops();
    const current = stops.indexOf(document.activeElement);
    const boundary = event.shiftKey ? current <= 0 : current === stops.length - 1;
    if (!boundary && workspace.contains(document.activeElement)) return;
    event.preventDefault();
    const next = event.shiftKey ? stops.at(-1) : stops[0];
    next?.focus();
  });

  directory.addEventListener('click', event => {
    const category = event.target.closest('[data-tool-group]');
    if (category) {
      selectCategory(category.dataset.toolGroup);
      confirmEquipmentCategory();
    }
    if (event.target.closest('[data-open-installed-mods]') && typeof openInstalledEquipmentSettings === 'function') openInstalledEquipmentSettings();
  });

  directory.addEventListener('keydown', event => {
    const tab = event.target.closest('[data-tool-group]');
    if (!tab) return;
    const index = categories.findIndex(category => category.id === tab.dataset.toolGroup);
    const next = {
      ArrowLeft: (index + categories.length - 1) % categories.length,
      ArrowRight: (index + 1) % categories.length,
      Home: 0,
      End: categories.length - 1
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectCategory(categories[next].id, true);
    confirmEquipmentCategory();
  });

  return Object.freeze({
    sync, noteNavigation, renderDirectory, bindEditor, scrollToStart, updateContext, confirmEquipmentCategory,
    taskTitle: tool => tool.status === 'available' ? tasks[tool.id]?.[0] || tool.name : tool.name,
    taskDescription: tool => tool.status === 'available' ? tasks[tool.id]?.[1] || tool.description : tool.description
  });
})();
