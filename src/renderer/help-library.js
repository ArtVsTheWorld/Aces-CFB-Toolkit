const ToolkitHelp = (() => {
  const groups = [
    ['Equipment', [
      ['Equipment Quickstart', [
        'Refresh gear in one run. Choose recipient teams, confirm your installed mods, and select Preview Outfits. Quickstart picks donor outfits and runs the finishing passes.',
        'For true freshmen, open Player Filters and enable True Freshmen Only. Player Memory and original EA roster protection still apply.',
        'Open Customize to choose a different donor file, edit pools and accessories, or adjust visor and secondary accessory chances. Player Memory lets you outfit new arrivals in later seasons. Protect Original EA Roster Players covers verified EA players and Real Players imports.'
      ]],
      ['Equipment Randomizer', [
        'Recipient Teams and Player Filters decide who changes. Donor Settings decides whose gear gets copied. Choose top-rated players by position or select specific donors from the active save or a separate file.',
        'Cross-position mixing widens the donor positions. Multiple-donor mixing lets one outfit use pieces from several players. Equipment Pools & Style controls extra gear and No Drip reduces accessories.',
        'To copy handpicked outfits closely, select your donors, set both mixing chances to 0%, and turn off extra pools and No Drip. Preview shows any fit or team-brand corrections.'
      ]],
      ['Equipment Patcher', [
        'Use Choose Fixes to pick passes, then Adjust beside any pass to change its settings. Preview Fixes shows their combined result.',
        'Helmet Repair Only preserves allowed combinations. Balance All also moves existing gear toward your position targets. Visor and mouthpiece passes can add gear or update equipped items. Uniform passes cover pants, jerseys, undershirts, socks, and fit.',
        'Recolor Accessories controls main colors, accents, and tape. Match Player Accessory Color makes tape follow the player’s accessory color. Add Tattoos preserves existing sleeves and tattoos. By Position rolls once per eligible player. Fill to Frequency targets each position across the selected teams. One Rate keeps the per-team limit. Clear Tattoos is a separate pass.',
        'Fill to Frequency works toward a target using eligible openings. Chance mode rolls separately for each eligible player.'
      ]],
      ['Equipment Mapper', [
        'Assign, Replace, or Remove lets you target an exact item, then narrow by team, position, or individual player. Queue several rules to preview together.',
        'Only When Wearing can match all listed items or any one of them. Rule Options controls frequency, source colors, and the color to apply. Use Add Another Item to assign a compatible helmet and facemask together.',
        'Preview shows fit conflicts. Inspect any proposed outfit fixes and decide whether to use the fix, skip the player, or keep the conflict.'
      ]],
      ['Equipment Reset', [
        'Return a save to base-game gear before removing equipment mods. Verified original EA players get their original outfits when matched. Other players receive position-appropriate stock gear.',
        'Full Reset runs after confirmation. Remove Selected Mods previews only the chosen sources, even if already uninstalled. Stock IDs shared with mods stay in place. Check the report for skipped players. Real CFB Player Tattoos protection applies to both modes.'
      ]]
    ]],
    ['Players', [
      ['Real Players', [
        'Use a Year 0 preseason Dynasty. Crew’s roster is included, and you can choose a separate Crew dynasty as the donor.',
        'Preview tries fictional players at the same position first, then fictional reserves elsewhere on the same team. A lower-rated real player at the same position is a last resort that you must select and confirm. Replacements use Crew’s saved face and portrait, verified base-game gear, and Crew’s jersey when available. They inherit the outgoing player’s NIL values and are covered by Original EA protection.',
        'Import Ratings for Existing Real Players is optional. Review ratings, archetype, development, skill caps, and abilities before selecting updates.'
      ]],
      ['Player DNA', [
        'Body Types uses height and weight to suggest a build. Animation Styles varies position-appropriate movement. Enable either pass on its own and narrow the run with Player Filters.',
        'Animation Styles fills default styles first. Replace Existing Styles lets you redo players who already have custom styles. The save has a fixed capacity for new style records. Your Road to Glory player is protected.'
      ]],
      ['Jersey Renumber', [
        'Standard uses position preferences and permits some opposite-side number sharing. No Duplicates gives each player on the selected team a unique number.',
        'Jersey Settings includes Player Locks, Retired Numbers, Team Traditions, and Promotion Chances. Preview explains changes such as duplicates and promotions.'
      ]],
      ['Commentary IDs', [
        'Analyze Matches checks which names the game can say. Start with true freshmen or expand the scan with Player Filters.',
        'Matching Rules sets how sound-alikes and first-name fallbacks are suggested. Review uncertain matches individually. Original EA players are protected.'
      ]],
      ['NIL Toggle', [
        'Allow In-Game Editing turns off the player’s NIL editing flag. Restrict In-Game Editing turns it on. Use filters to choose which players to change.',
        'This flag controls editing eligibility. The Toolkit uses a separate identity check for original EA players and Real Players imports.'
      ]]
    ]],
    ['Teams & Dynasty', [
      ['Roster Generator', [
        'Choose the teams to replace, their target average player overall, and a class-year mix. Shared Settings covers potential, schemes, position talent, names, appearance, and supported depth charts.',
        'Edit Team Settings customizes one school. Bulk Team Editor lets you work on several and preserve team exceptions.',
        'Generation replaces selected rosters, including original EA players, and resets affected stats. Review each team before applying. Dynasty, Play Now rosters, and Road to Glory are supported. Your RTG player is protected.'
      ]],
      ['Team Boost', [
        'Raise or lower selected ratings. Choose all players or players above or below their position-room average, then choose a position-aware rating set or specific attributes.',
        'Use a positive range to raise ratings or a negative range to lower them. Position Ranges lets you give one group a different adjustment. For preseason balancing, run Team Boost after training results.'
      ]],
      ['Dealbreaker Fixer', [
        'Edit Mix sets the starting odds. None is a minimum share of players without dealbreakers. Raising it leaves existing dealbreakers in place.',
        'Edit Protections can preserve individual players and particular dealbreakers. You can limit Playing Style to HB, WR, and TE or repair invalid assignments. Original EA players and your RTG player are protected.'
      ]],
      ['Smart Force Win', [
        'Choose Evaluate and Propose Force Wins or Clear Existing, then set the schedule scope, matchup model, and teams to skip. Preview explains the projected winner. Use Leave This Matchup Unchanged to exclude a game.',
        'Week 0 Preview marks staged CPU games as Reset + Force Win. Played games are protected. From Week 1 on, the active week stays locked.'
      ]]
    ]],
    ['Saves, Presets & History', [
      ['Active Save & Preview', [
        'The Active Save receives changes when you select Apply. A separate donor file supplies equipment or player data and stays read-only.',
        'Preview shows proposed changes and who or what was skipped. Apply writes the reviewed plan and creates a backup. Rebuild Preview after a setup change or an in-game save.'
      ]],
      ['Installed Equipment Mods', [
        'Confirm which mods your game has installed. Pick the base-game-only option for a vanilla setup. A tool’s Equipment Pools controls the additions that run can make.'
      ]],
      ['Config Presets', [
        'Save Preset stores the tool setup. Use the overflow menu to import, export, or delete presets. Recheck team or player selections when moving a setup to a different save.'
      ]],
      ['History & Settings', [
        'History starts on This Dynasty. Switch to All Dynasties to see other saves. Each run can show its saved review, report, backup details, and file location. Export for Discord creates a ZIP with local paths removed.',
        'Settings controls the theme, text size, colors, artwork, installed mods, and in-app ratings display. CSV exports keep the numeric ratings. The interactive tutorial can be replayed from this page.',
        'Long Snap Fixer is temporarily hidden while a reported connection between nonzero Long Snap ratings and field-goal accuracy is investigated.'
      ]]
    ]]
  ];
  let selected = '0-0';

  function render(container, { navigate, getPage }) {
    const topicId = (group, topic) => group + '-' + topic;
    container.innerHTML = `<section class="toolkit-help" aria-labelledby="help-library-title">
      <header class="toolkit-help-header">
        <div><h1 id="help-library-title">Tool Library</h1><p>Browse guides by tool group.</p></div>
        <button type="button" class="button" data-help-tutorial aria-haspopup="dialog">Run Interactive Tutorial</button>
      </header>
      <div class="toolkit-help-groups" aria-label="Help topics">
        ${groups.map(([heading, topics], group) => `<section class="toolkit-help-group" aria-labelledby="help-group-${group}">
          <h2 id="help-group-${group}">${escapeHtml(heading)}</h2>
          ${topics.map(([title], topic) => `<button type="button" class="toolkit-help-topic" data-help-topic="${topicId(group, topic)}" aria-controls="help-guide" aria-pressed="false">${escapeHtml(title)}</button>`).join('')}
        </section>`).join('')}
      </div>
      <article class="toolkit-help-guide" id="help-guide" aria-labelledby="help-guide-title"></article>
    </section>`;
    const guide = container.querySelector('#help-guide');
    const buttons = [...container.querySelectorAll('[data-help-topic]')];
    function show(topic, focus) {
      selected = topic;
      const [groupIndex, itemIndex] = topic.split('-').map(Number);
      const [heading, topics] = groups[groupIndex];
      const [title, paragraphs] = topics[itemIndex];
      for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.helpTopic === selected));
      guide.innerHTML = `<p class="toolkit-help-category">${escapeHtml(heading)}</p><h2 id="help-guide-title" tabindex="-1">${escapeHtml(title)}</h2>
        ${paragraphs.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join('')}`;
      if (focus) guide.querySelector('#help-guide-title').focus();
    }
    for (const button of buttons) button.addEventListener('click', event => {
      show(button.dataset.helpTopic, event.detail === 0);
      if (event.detail !== 0 && matchMedia('(max-width: 870px)').matches) guide.scrollIntoView({ block: 'nearest' });
    });
    container.querySelector('[data-help-tutorial]').addEventListener('click', () => ToolkitTutorial.open({ navigate, getPage }));
    show(selected, false);
  }
  return Object.freeze({ render });
})();
