// Minimalist Button Micro-Interaction Trigger
function triggerLocalButtonFeedback(btnEl, isAdded) {
  if (!btnEl) return;

  btnEl.classList.remove('btn-minimal-pop');
  void btnEl.offsetWidth; // force reflow
  btnEl.classList.add('btn-minimal-pop');

  // Pulse badge in navbar
  const badgeEl = document.getElementById('watchlistCount');
  if (badgeEl) {
    badgeEl.classList.remove('badge-pulse-anim');
    void badgeEl.offsetWidth;
    badgeEl.classList.add('badge-pulse-anim');
  }

  setTimeout(() => {
    btnEl.classList.remove('btn-minimal-pop');
  }, 400);
}

// Scroll Navbar Effect
window.addEventListener('scroll', () => {
  const mainNav = document.getElementById('mainNav');
  if (mainNav) {
    mainNav.classList.toggle('scrolled', window.scrollY > 30);
  }
}, { passive: true });

// Keyboard ESC & Shortcuts
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const episodeDrawer = document.getElementById('playerEpisodeDrawer');
    const playerModal = document.getElementById('playerModal');
    const detailModal = document.getElementById('detailModal');

    if (episodeDrawer && episodeDrawer.classList.contains('active')) {
      if (typeof closePlayerEpisodeDrawer === 'function') closePlayerEpisodeDrawer();
      return;
    }
    if (playerModal && playerModal.classList.contains('active')) {
      if (typeof closePlayer === 'function') closePlayer();
      return;
    }
    if (detailModal && detailModal.classList.contains('active')) {
      if (typeof closeModal === 'function') closeModal();
      return;
    }
    return;
  }

  // AI Matcher keyboard shortcuts: only when AI view is active, no overlay/modal is open, and not typing
  const activeTag = document.activeElement ? document.activeElement.tagName : '';
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

  const isPlayerOpen = document.getElementById('playerModal')?.classList.contains('active');
  const isModalOpen = document.getElementById('detailModal')?.classList.contains('active');
  const isPortalOpen = document.getElementById('aiPortalOverlay')?.classList.contains('active');
  if (isPlayerOpen || isModalOpen || isPortalOpen) return;

  if (typeof currentView !== 'undefined' && currentView === 'ai') {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (typeof aiActionPass === 'function') aiActionPass();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (typeof aiActionWatch === 'function') aiActionWatch();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (typeof aiActionSave === 'function') aiActionSave();
    }
  }
});
