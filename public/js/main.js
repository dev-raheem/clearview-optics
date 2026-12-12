/* ClearView Optics — site interactions */
(() => {
  'use strict';

  // Revenue share offered to the hospital (percent). Change here to update the whole site.
  const SHARE_MIN = 30;
  const SHARE_MAX = 40;
  const CONTACT_EMAIL = 'clearview2k25@gmail.com';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');

  /* ---------- Revenue share labels (single source of truth) ---------- */
  $$('.js-share-range').forEach(el => { el.textContent = `${SHARE_MIN}–${SHARE_MAX}`; });
  $$('.js-cv-range').forEach(el => { el.textContent = `${100 - SHARE_MAX}–${100 - SHARE_MIN}`; });
  $$('.js-hosp-amt').forEach(el => { el.textContent = `${inr(SHARE_MIN * 10)}–${inr(SHARE_MAX * 10)}`; });
  $$('.js-cv-amt').forEach(el => { el.textContent = `${inr((100 - SHARE_MAX) * 10)}–${inr((100 - SHARE_MIN) * 10)}`; });

  /* ---------- Header: scrolled state, mobile menu, back-to-top ---------- */
  const header = $('#siteHeader');
  const toTop = $('#toTop');
  const onScroll = () => {
    const y = window.scrollY;
    header.classList.toggle('scrolled', y > 30);
    toTop.classList.toggle('show', y > 800);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  const toggle = $('#navToggle');
  const navLinks = $('#navLinks');
  const setMenu = open => {
    header.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  toggle.addEventListener('click', () => setMenu(!header.classList.contains('menu-open')));
  $$('a', navLinks).forEach(a => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
  document.addEventListener('click', e => {
    if (header.classList.contains('menu-open') && !header.contains(e.target)) setMenu(false);
  });

  /* ---------- Active nav link while scrolling ---------- */
  const linkFor = new Map($$('a[href^="#"]', navLinks).map(a => [a.getAttribute('href').slice(1), a]));
  const spy = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      linkFor.forEach(a => a.classList.remove('active'));
      const link = linkFor.get(entry.target.id);
      if (link && !link.classList.contains('btn')) link.classList.add('active');
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('main section[id]').forEach(s => spy.observe(s));

  /* ---------- Reveal on scroll ---------- */
  const revealer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        revealer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  $$('.reveal').forEach(el => revealer.observe(el));

  /* ---------- Count-up numbers ---------- */
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const counter = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      counter.unobserve(el);
      const target = Number(el.dataset.count);
      if (reduceMotion || target === 0) { el.textContent = target.toLocaleString('en-IN'); return; }
      const start = performance.now();
      const duration = 1400;
      const tick = now => {
        const p = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased).toLocaleString('en-IN');
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, { threshold: 0.6 });
  $$('[data-count]').forEach(el => counter.observe(el));

  /* ---------- Revenue calculator ---------- */
  const orders = $('#orders');
  const avg = $('#avg');
  const share = $('#share');
  if (orders && avg && share) {
    share.min = SHARE_MIN;
    share.max = SHARE_MAX;
    share.value = Math.round((SHARE_MIN + SHARE_MAX) / 2);

    const fill = input => {
      const pct = ((input.value - input.min) / (input.max - input.min)) * 100;
      input.style.setProperty('--p', pct + '%');
    };
    const splitBar = $('.split__h');

    const update = () => {
      const o = Number(orders.value);
      const a = Number(avg.value);
      const s = Number(share.value);
      const sales = o * a;
      const hospital = sales * s / 100;

      $('#ordersOut').textContent = o.toLocaleString('en-IN');
      $('#avgOut').textContent = inr(a);
      $('#shareOut').textContent = s + '%';
      $('#salesMonthly').textContent = inr(sales);
      $('#hospMonthly').textContent = inr(hospital);
      $('#hospYearly').textContent = inr(hospital * 12);
      if (splitBar) splitBar.style.flexBasis = s + '%';
      [orders, avg, share].forEach(fill);
    };
    [orders, avg, share].forEach(input => input.addEventListener('input', update));
    update();
  }

  /* ---------- Partnership enquiry form ---------- */
  const form = $('#enquiryForm');
  if (form) {
    const status = $('#formStatus');
    const btn = $('#submitBtn');
    const btnLabel = $('.btn__label', btn);
    const btnIcon = $('.ic', btn);

    const setFieldError = (name, message) => {
      const errEl = $(`[data-err="${name}"]`, form);
      const input = form.elements[name];
      if (errEl) errEl.textContent = message || '';
      if (input) {
        input.closest('.field')?.classList.toggle('invalid', Boolean(message));
        input.setAttribute('aria-invalid', message ? 'true' : 'false');
      }
    };
    const clearErrors = () => ['hospital', 'name', 'phone', 'email'].forEach(n => setFieldError(n, ''));

    const validate = data => {
      const errors = {};
      if (data.hospital.trim().length < 2) errors.hospital = 'Please enter the hospital or clinic name.';
      if (data.name.trim().length < 2) errors.name = 'Please enter the contact person\'s name.';
      const digits = data.phone.replace(/\D/g, '');
      if (!/^[+\d\s()-]+$/.test(data.phone.trim()) || digits.length < 10 || digits.length > 13) {
        errors.phone = 'Please enter a valid phone number (10 digits or more).';
      }
      if (data.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email.trim())) {
        errors.email = 'Please enter a valid email address.';
      }
      return errors;
    };

    const mailtoLink = data => {
      const body = [
        `Hospital / Clinic: ${data.hospital}`,
        `Contact person: ${data.name}`,
        `Phone: ${data.phone}`,
        `Email: ${data.email}`,
        `City: ${data.city}`,
        `Preferred setup: ${data.model}`,
        '',
        data.message,
      ].join('\n');
      return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Partnership enquiry - ' + data.hospital)}&body=${encodeURIComponent(body)}`;
    };

    const showStatus = (type, nodes) => {
      status.className = 'form__status ' + type;
      status.replaceChildren(...nodes);
    };

    const setLoading = loading => {
      btn.disabled = loading;
      btnLabel.textContent = loading ? 'Sending…' : 'Send Partnership Enquiry';
      if (loading) {
        const spin = document.createElement('span');
        spin.className = 'spinner';
        btnIcon.replaceWith(spin);
      } else {
        $('.spinner', btn)?.replaceWith(btnIcon);
      }
    };

    form.addEventListener('input', e => {
      if (e.target.name) setFieldError(e.target.name, '');
    });

    form.addEventListener('submit', async e => {
      e.preventDefault();
      clearErrors();
      status.className = 'form__status';

      const data = Object.fromEntries(new FormData(form));
      const errors = validate(data);
      if (Object.keys(errors).length) {
        Object.entries(errors).forEach(([k, v]) => setFieldError(k, v));
        form.elements[Object.keys(errors)[0]].focus();
        return;
      }

      setLoading(true);
      try {
        const res = await fetch('/api/enquiry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (json.fields) {
            Object.entries(json.fields).forEach(([k, v]) => setFieldError(k, v));
            return;
          }
          throw new Error(json.error || 'Request failed');
        }
        const strong = document.createElement('strong');
        strong.textContent = `Thank you, ${data.name.trim()}! `;
        showStatus('ok', [strong, document.createTextNode('Your partnership enquiry has been received. The ClearView Optics team will contact you shortly.')]);
        form.reset();
      } catch {
        // Server unreachable (e.g. page opened as a file): offer email instead.
        const link = document.createElement('a');
        link.href = mailtoLink(data);
        link.textContent = 'send it by email';
        showStatus('error', [
          document.createTextNode('We could not submit the form right now. Please '),
          link,
          document.createTextNode(` instead, or call us at +91 87360 50027.`),
        ]);
      } finally {
        setLoading(false);
      }
    });
  }

  /* ---------- Footer year ---------- */
  const year = $('#year');
  if (year) year.textContent = new Date().getFullYear();
})();
