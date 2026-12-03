const ToolkitTutorial = (() => {
  const invite = document.getElementById('focused-tutorial-invite');
  const key = 'focused-toolkit-tutorial-seen';
  const nav = page => `#tool-navigation [data-page="${page}"]`;
  const steps = [
    { page: 'tools', anchor: '#change-save', title: 'Select a Save',
      text: 'Start here to open a save. Check the name beside this button before choosing a tool.' },
    { page: 'tools', anchor: '#tool-directory [data-open-installed-mods]', title: 'Confirm Your Equipment Mods',
      text: 'The Equipment category asks which mods are installed. Choose Use Base Game Only if you use none. All equipment tools share that setup. Change it here any time.' },
    { page: 'tools', anchor: '#tool-directory [role="tab"][aria-selected="true"]', title: 'Choose a Tool and Its Scope',
      text: 'Pick a category and open the tool for the change you want. In the tool, narrow the scope to the teams, players, or games you mean to change.' },
    { page: 'tools', anchor: ['#directory-action-equipment-mapper', '#tools-tab-equipment'], title: 'Practice a Preview',
      text: 'Preview shows proposed changes without editing the save. Try it below. In a real tool, check the updated Preview before Apply, which backs up your save and writes the reviewed changes.' },
    { page: 'history', anchor: nav('history'), title: 'Find Reviews and Reports',
      text: 'Open History to revisit a run, see its backup, or find a detailed report. Saved previews are read-only.' },
    { page: 'settings', anchor: '#theme-select', title: 'Make the Toolkit Easier to Read',
      text: 'Change the theme, text size, colors, or ratings display in Settings. Open Help again to replay this tour.' }
  ];
  let session;

  function showInvite() {
    try { invite.hidden = localStorage.getItem(key) === 'yes'; }
    catch { invite.hidden = false; }
  }

  function dismissInvite() {
    invite.hidden = true;
    try { localStorage.setItem(key, 'yes'); } catch { /* The invitation stays dismissed for this launch. */ }
  }

  function findTarget({ page, anchor }) {
    return [anchor, nav(page)].flat()
      .flatMap(selector => [...document.querySelectorAll(selector)])
      .find(node => node.getClientRects().length && !node.closest('[hidden]'));
  }

  function place(session) {
    const { panel, ring, step, dialog } = session;
    const target = findTarget(steps[step]);
    const width = dialog.clientWidth;
    const height = dialog.clientHeight;
    const border = 12;
    if (!target) {
      ring.hidden = true;
      panel.style.inset = `${border}px auto auto ${border}px`;
      panel.style.maxHeight = `${Math.max(0, height - 2 * border)}px`;
      return;
    }

    const rect = target.getBoundingClientRect();
    const left = Math.max(4, rect.left - 4);
    const right = Math.min(width - 4, rect.right + 4);
    const top = Math.max(4, rect.top - 4);
    const bottom = Math.min(height - 4, rect.bottom + 4);
    ring.hidden = right <= left || bottom <= top;
    ring.style.left = `${left}px`;
    ring.style.top = `${top}px`;
    ring.style.width = `${Math.max(0, right - left)}px`;
    ring.style.height = `${Math.max(0, bottom - top)}px`;

    const above = Math.max(0, top - 2 * border);
    const below = Math.max(0, height - bottom - 2 * border);
    const useBelow = below >= above || below >= panel.scrollHeight;
    const maxHeight = Math.max(above, below);
    const x = Math.max(border, Math.min(left, width - panel.offsetWidth - border));
    const minimumUsefulHeight = panel.querySelector('header').offsetHeight + panel.querySelector('footer').offsetHeight + 100;
    if (maxHeight < minimumUsefulHeight || ring.hidden) {
      panel.style.inset = `${border}px auto auto ${x}px`;
      panel.style.maxHeight = `${Math.max(0, height - 2 * border)}px`;
      return;
    }
    panel.style.inset = useBelow ? `${bottom + border}px auto auto ${x}px` : `auto auto ${height - top + border}px ${x}px`;
    panel.style.maxHeight = `${useBelow ? below : above}px`;
  }

  function draw() {
    const current = steps[session.step];
    if (session.getPage() !== current.page) session.navigate(current.page);
    const heading = session.dialog.querySelector('#tutorial-step-title');
    heading.textContent = current.title;
    session.dialog.querySelector('#tutorial-step-text').textContent = current.text;
    session.dialog.querySelector('[data-tour-progress]').textContent = `${session.step + 1} of ${steps.length}`;
    session.dialog.querySelector('[data-tour-back]').hidden = session.step === 0;
    session.dialog.querySelector('[data-tour-next]').textContent = session.step === steps.length - 1 ? 'Finish' : 'Next';
    session.dialog.querySelector('[data-tour-sample]').hidden = session.step !== 3;
    session.dialog.querySelector('.tutorial-content').scrollTop = 0;

    const target = findTarget(current);
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    place(session);
    heading.focus({ preventScroll: true });
  }

  function close() {
    const { dialog, opener, getPage, navigate, returnPage, reposition } = session;
    if (getPage() !== returnPage) navigate(returnPage);
    dismissInvite();
    dialog.close();
    dialog.remove();
    window.removeEventListener('resize', reposition);
    document.removeEventListener('scroll', reposition, true);
    session = undefined;
    const fallback = document.querySelector('[data-help-tutorial]') ?? document.querySelector('#tool-navigation [data-page="help"]');
    (opener?.isConnected && !opener.closest('[hidden]') ? opener : fallback)?.focus({ preventScroll: true });
  }

  function open({ navigate, getPage }) {
    if (session || document.querySelector('dialog[open], #focused-workspace:not([hidden])')) return;
    const opener = document.activeElement;
    const from = getPage();
    if (!from) return;
    const returnPage = from === 'saved-review' ? 'history' : from === 'season-lines' ? 'tools' : from;
    const dialog = document.createElement('dialog');
    dialog.className = 'tutorial-guide';
    dialog.setAttribute('aria-labelledby', 'tutorial-step-title');
    dialog.setAttribute('aria-describedby', 'tutorial-step-text');
    dialog.innerHTML = `<div class="tutorial-spotlight" aria-hidden="true"></div>
      <section class="tutorial-panel">
        <header class="tutorial-header">
          <div><p data-tour-progress></p><h2 id="tutorial-step-title" tabindex="-1"></h2></div>
          <button type="button" class="focused-close" data-tour-close aria-label="Close tutorial">×</button>
        </header>
        <div class="tutorial-content">
          <p class="tutorial-copy" id="tutorial-step-text"></p>
          <div class="tutorial-sample" data-tour-sample hidden>
            <p><strong>Sample equipment conflict</strong><br>Practice with a fictional outfit.</p>
            <button type="button" class="button secondary" data-tour-preview>Preview Sample</button>
            <fieldset data-tour-conflict hidden>
              <legend>Cutoff pants overlap a knee brace. Choose an outcome.</legend>
              <label><input type="radio" name="tour-conflict" value="The sample fix keeps the pants and removes the braces."> Review fix</label>
              <label><input type="radio" name="tour-conflict" value="The sample outfit stays as it is."> Skip</label>
              <label><input type="radio" name="tour-conflict" value="The sample change keeps the known clash."> Apply anyway</label>
              <p data-tour-outcome role="status"></p>
            </fieldset>
          </div>
        </div>
        <footer class="tutorial-actions">
          <button type="button" class="button secondary" data-tour-close>Skip Tour</button>
          <button type="button" class="button secondary" data-tour-back>Back</button>
          <button type="button" class="button" data-tour-next>Next</button>
        </footer>
      </section>`;
    const panel = dialog.querySelector('.tutorial-panel');
    const reposition = () => { if (session) place(session); };
    session = { dialog, panel, ring: dialog.querySelector('.tutorial-spotlight'), opener, getPage, navigate, returnPage, reposition, step: 0 };
    dialog.addEventListener('click', event => {
      if (event.target.closest('[data-tour-close]')) close();
      else if (event.target.closest('[data-tour-back]')) {
        session.step -= 1;
        draw();
      } else if (event.target.closest('[data-tour-next]')) {
        if (session.step === steps.length - 1) close();
        else {
          session.step += 1;
          draw();
        }
      } else if (event.target.closest('[data-tour-preview]')) {
        event.target.hidden = true;
        const conflict = dialog.querySelector('[data-tour-conflict]');
        conflict.hidden = false;
        place(session);
        conflict.querySelector('input').focus();
      }
    });
    dialog.addEventListener('change', event => {
      if (event.target.name !== 'tour-conflict') return;
      dialog.querySelector('[data-tour-outcome]').textContent = event.target.value;
      place(session);
    });
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    document.body.append(dialog);
    dialog.showModal();
    window.addEventListener('resize', reposition);
    document.addEventListener('scroll', reposition, true);
    draw();
  }

  function bind(navigate, getPage) {
    invite.querySelector('[data-tutorial-skip]').addEventListener('click', dismissInvite);
    for (const launcher of document.querySelectorAll('[data-tutorial-open]')) {
      launcher.addEventListener('click', () => open({ navigate, getPage }));
    }
    showInvite();
  }

  return Object.freeze({ active: () => Boolean(session), open, bind });
})();
