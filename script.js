(() => {
  const root = document.documentElement;

  /* ---------- Theme ---------- */
  const themeToggle = document.querySelector('.theme-toggle');
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

  const readStored = () => {
    try { return localStorage.getItem('theme'); } catch (e) { return null; }
  };
  const writeStored = (value) => {
    try { localStorage.setItem('theme', value); } catch (e) { /* storage unavailable */ }
  };

  const applyTheme = (theme) => {
    root.setAttribute('data-theme', theme);
    themeToggle?.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    if (themeMeta) themeMeta.setAttribute('content', theme === 'dark' ? '#0F0F0D' : '#F5F3EE');
  };

  applyTheme(root.getAttribute('data-theme') || (darkQuery.matches ? 'dark' : 'light'));

  themeToggle?.addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    writeStored(next);
  });

  // Follow the OS setting until the visitor picks a theme themselves.
  darkQuery.addEventListener?.('change', (e) => {
    const stored = readStored();
    if (stored !== 'light' && stored !== 'dark') applyTheme(e.matches ? 'dark' : 'light');
  });

  /* ---------- Mobile navigation ---------- */
  const navToggle = document.querySelector('.nav-toggle');
  const navMenu = document.getElementById('nav-menu');

  const setMenuOpen = (open) => {
    if (!navToggle || !navMenu) return;
    navMenu.classList.toggle('is-open', open);
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };

  navToggle?.addEventListener('click', () => {
    setMenuOpen(!navMenu.classList.contains('is-open'));
  });
  navMenu?.addEventListener('click', (e) => {
    if (e.target.closest('a')) setMenuOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && navMenu?.classList.contains('is-open')) {
      setMenuOpen(false);
      navToggle.focus();
    }
  });
  document.addEventListener('click', (e) => {
    if (navMenu?.classList.contains('is-open') && !e.target.closest('.nav')) setMenuOpen(false);
  });
  window.matchMedia('(min-width: 901px)').addEventListener?.('change', (e) => {
    if (e.matches) setMenuOpen(false);
  });

  /* ---------- Header state + active section ---------- */
  const header = document.querySelector('.site-header');
  const navLinks = Array.from(document.querySelectorAll('.nav-links a'));
  const sections = navLinks
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);

  let ticking = false;
  const onScroll = () => {
    ticking = false;
    header?.classList.toggle('is-scrolled', window.scrollY > 8);

    const probe = window.innerHeight * 0.35;
    let currentId = null;
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= probe) currentId = section.id;
    }
    // Once the contact footer dominates the viewport, no main-section link is "current".
    const footer = document.getElementById('contact');
    if (footer && footer.getBoundingClientRect().top <= probe) currentId = null;

    navLinks.forEach((link) => {
      const active = link.getAttribute('href') === `#${currentId}`;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
  };

  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(onScroll);
    }
  }, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* ---------- Reveal on scroll ---------- */
  // Children of a [data-reveal-group] reveal one after another.
  document.querySelectorAll('[data-reveal-group]').forEach((group) => {
    Array.from(group.children).forEach((child, i) => {
      child.setAttribute('data-reveal', '');
      child.style.setProperty('--d', `${Math.min(i, 6) * 70}ms`);
    });
  });

  const revealables = document.querySelectorAll('[data-reveal]');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealables.forEach((el) => el.classList.add('is-visible'));
  } else {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
    revealables.forEach((el) => observer.observe(el));
  }

  /* ---------- Footer year ---------- */
  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  /* ---------- Ask Me chat ---------- */
  setupChat(document.querySelector('.chat'));
})();

function setupChat(chat) {
  if (!chat) return;

  const MAX_TURNS = 5;            // question/answer pairs sent as context
  const MAX_QUESTION_CHARS = 500;
  const TIMEOUT_MS = 25000;
  const CONTACT_EMAIL = 'career.chakshugrover@gmail.com';

  const log = chat.querySelector('.chat-log');
  const form = chat.querySelector('.chat-form');
  const input = chat.querySelector('#chat-input');
  const sendBtn = chat.querySelector('.chat-send');
  const suggest = chat.querySelector('.chat-suggest');
  const clearBtn = chat.querySelector('.chat-clear');
  const greeting = log.firstElementChild.cloneNode(true);

  let history = []; // [{ question, answer }], newest last
  let busy = false;
  let controller = null;

  const scrollToEnd = () => { log.scrollTop = log.scrollHeight; };

  const MAX_INPUT_HEIGHT = 140;
  const autoGrow = () => {
    input.style.height = 'auto';
    // scrollHeight excludes the border, and the box is border-box sized.
    const border = input.offsetHeight - input.clientHeight;
    const wanted = input.scrollHeight + border;
    input.style.height = `${Math.min(wanted, MAX_INPUT_HEIGHT)}px`;
    input.style.overflowY = wanted > MAX_INPUT_HEIGHT ? 'auto' : 'hidden';
  };

  const updateSend = () => {
    sendBtn.disabled = busy || input.value.trim() === '';
  };

  const addMessage = (role, text, { error = false } = {}) => {
    const el = document.createElement('div');
    el.className = `msg msg-${role}${error ? ' msg-error' : ''}`;
    if (role === 'bot') renderAnswer(el, text);
    else {
      const p = document.createElement('p');
      p.textContent = text;
      el.append(p);
    }
    log.append(el);
    scrollToEnd();
    return el;
  };

  const showTyping = () => {
    const el = document.createElement('div');
    el.className = 'msg msg-bot msg-typing';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-label', 'Assistant is typing');
    el.append(document.createElement('span'), document.createElement('span'), document.createElement('span'));
    log.append(el);
    scrollToEnd();
    return el;
  };

  const ask = async (raw) => {
    const question = raw.trim().slice(0, MAX_QUESTION_CHARS);
    if (!question || busy) return;

    busy = true;
    suggest.hidden = true;
    input.value = '';
    autoGrow();
    updateSend();
    addMessage('user', question);

    // A Groq key in chat-config.js (testing only: the key is public) wins over the
    // Cloudflare Worker URL in data-endpoint.
    const config = window.CHAT_CONFIG || {};
    const apiKey = (config.groqApiKey || '').trim();
    const endpoint = (chat.dataset.endpoint || '').trim();
    if (!apiKey && !endpoint) {
      addMessage('bot', `The assistant isn't connected yet. In the meantime, email ${CONTACT_EMAIL}.`, { error: true });
      busy = false;
      updateSend();
      return;
    }

    const typing = showTyping();
    controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const turns = history.slice(-MAX_TURNS);
      const answer = apiKey
        ? await askGroq({ apiKey, model: config.model, systemPrompt: config.systemPrompt }, question, turns, controller.signal)
        : await askWorker(endpoint, question, turns, controller.signal);
      typing.remove();
      addMessage('bot', answer);
      history = [...history, { question, answer }].slice(-MAX_TURNS);
    } catch (err) {
      typing.remove();
      if (err.name === 'AbortError' && controller.cleared) return; // chat was cleared mid-request
      const message = err instanceof ChatError
        ? err.message
        : err.name === 'AbortError'
          ? 'That took too long. Please try again.'
          : "Couldn't reach the assistant. Check your connection and try again.";
      addMessage('bot', message, { error: true });
    } finally {
      clearTimeout(timer);
      controller = null;
      busy = false;
      updateSend();
    }
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    ask(input.value);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      ask(input.value);
    }
  });

  input.addEventListener('input', () => {
    autoGrow();
    updateSend();
  });

  suggest.addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (button) ask(button.textContent);
  });

  clearBtn.addEventListener('click', () => {
    if (controller) {
      controller.cleared = true;
      controller.abort();
    }
    history = [];
    log.replaceChildren(greeting.cloneNode(true));
    suggest.hidden = false;
    input.value = '';
    autoGrow();
    updateSend();
    input.focus();
  });

  autoGrow();
  updateSend();
}

class ChatError extends Error {}

/** Ask the Cloudflare Worker in ../ask-worker, which holds the key and the resume. */
async function askWorker(endpoint, question, turns, signal) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history: turns }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.answer !== 'string' || !data.answer.trim()) {
    throw new ChatError(data.error || 'Something went wrong. Please try again.');
  }
  return data.answer;
}

/**
 * Ask Groq straight from the browser. Testing only: the key is visible to every visitor.
 * Mirrors the request the worker makes: system prompt + past turns + new question.
 */
async function askGroq({ apiKey, model, systemPrompt }, question, turns, signal) {
  const messages = [
    { role: 'system', content: systemPrompt || '' },
    ...turns.flatMap((turn) => [
      { role: 'user', content: turn.question },
      { role: 'assistant', content: turn.answer },
    ]),
    { role: 'user', content: question },
  ];

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    // gpt-oss reasons before answering and that counts toward max_tokens; 400 cut answers off.
    body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: 1000 }),
    signal,
  });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    console.error('Groq error', res.status, data?.error?.message);
    if (res.status === 401) throw new ChatError('The Groq API key was rejected. Check groqApiKey in chat-config.js.');
    if (res.status === 429) throw new ChatError('Lots of questions right now. Please try again in a minute.');
    throw new ChatError('The assistant is unavailable right now. Please try again.');
  }

  const answer = data?.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new ChatError('No answer came back. Please try again.');
  return answer;
}

/**
 * Render a model answer as safe DOM: paragraphs, "- " bullet lists, **bold**,
 * and clickable emails / http(s) links. Never uses innerHTML.
 */
function renderAnswer(container, text) {
  const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+/;
  let list = null;

  text.split(/\n+/).forEach((line) => {
    if (!line.trim()) return;
    if (BULLET.test(line)) {
      if (!list) {
        list = document.createElement('ul');
        container.append(list);
      }
      const li = document.createElement('li');
      appendInline(li, line.replace(BULLET, ''));
      list.append(li);
    } else {
      list = null;
      const p = document.createElement('p');
      appendInline(p, line.trim());
      container.append(p);
    }
  });
}

function appendInline(parent, text) {
  const TOKEN = /\*\*([^*]+)\*\*|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(https?:\/\/[^\s<>()]+)/g;
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    let token = match[0];
    let trailing = '';
    if (!match[1]) {
      // Keep sentence punctuation out of links: "email me at a@b.com."
      const stripped = token.replace(/[.,;:!?]+$/, '');
      trailing = token.slice(stripped.length);
      token = stripped;
    }
    if (match.index > last) parent.append(text.slice(last, match.index));

    if (match[1]) {
      const strong = document.createElement('strong');
      strong.textContent = match[1];
      parent.append(strong);
    } else {
      const a = document.createElement('a');
      a.textContent = token;
      if (match[2]) {
        a.href = `mailto:${token}`;
      } else {
        a.href = token;
        a.target = '_blank';
        a.rel = 'noopener';
      }
      parent.append(a);
    }
    if (trailing) parent.append(trailing);
    last = match.index + match[0].length;
  }
  if (last < text.length) parent.append(text.slice(last));
}
