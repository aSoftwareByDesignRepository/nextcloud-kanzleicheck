/* KanzleiCheck — composer paint layer (staff + portal faces).
 *
 * The chat composer is a plain textarea and stays one: it owns caret,
 * selection, IME, spellcheck and screen-reader interaction, and e2e
 * contracts pin tagName/rows/value. This module layers an aria-hidden
 * "paint" div underneath that renders the draft exactly the way
 * ChatRender::bodyHtml renders the sent message — same whitelist, same
 * pass order (escape → task: chips → bare URLs → `code` → *strong* →
 * _em_ → newlines). Marker characters stay in place but drop to muted
 * ink, so the source remains editable while the formatting is visible.
 *
 * Alignment rule: the textarea's (transparent) text and the paint's
 * styled text must map 1:1 per character or the caret drifts — so
 * styled spans may only use width-neutral styling (text-shadow,
 * color, background, text-decoration). No font-weight/size/style
 * changes, no inline padding. Italic is an underline here, never
 * font-style:italic — a real italic face is narrower than the
 * textarea's upright glyphs. The sent message (ChatRender) is where
 * italic is actually italic. repaint() copies the textarea's computed
 * font and padding+border metrics so the paint sits exactly over the text.
 */
(function () {
	'use strict';

	var escHtml = function (s) {
		return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;').replace(/'/g, '&#039;');
	};

	/* Mirror of OCA\KanzleiCheck\Service\ChatRender::bodyHtml, except markers
	 * are kept as faint spans (they must occupy their characters' width for
	 * caret alignment). Keep the pass order identical to the PHP. */
	var html = function (src) {
		var s = escHtml(src);
		var chips = 0;
		s = s.replace(/task:(\d+)/g, function (m) {
			return ++chips > 10 ? m : '<span class="kzc-cm-chip">' + m + '</span>';
		});
		s = s.replace(/https?:\/\/[^\s<>&"']+/g, function (m) {
			return '<span class="kzc-cm-url">' + m + '</span>';
		});
		s = s.replace(/`([^`\n]+)`/g, '<span class="kzc-cm-mark">`</span><code class="kzc-cm-code">$1</code><span class="kzc-cm-mark">`</span>');
		s = s.replace(/\*([^*\n]+)\*/g, '<span class="kzc-cm-mark">*</span><strong class="kzc-cm-b">$1</strong><span class="kzc-cm-mark">*</span>');
		s = s.replace(/_([^_\n]+)_/g, '<span class="kzc-cm-mark">_</span><em class="kzc-cm-i">$1</em><span class="kzc-cm-mark">_</span>');
		// trailing ZWSP: gives the empty last line a box (a lone trailing
		// <br> collapses) and keeps scrollHeight 1:1 with the textarea.
		return s.replace(/\n/g, '<br>') + '\u200b';
	};

	/* Clean render for display-only spots (reply quotes, previews): same
	 * whitelist and pass order as ChatRender::bodyHtml, but real elements
	 * and no marker spans — the output looks like a sent message. */
	var render = function (src) {
		var s = escHtml(src);
		var chips = 0;
		s = s.replace(/task:(\d+)/g, function (m) {
			return ++chips > 10 ? m : '<span class="kzc-task-chip" data-task-id="' + m.slice(5) + '">' + m + '</span>';
		});
		s = s.replace(/https?:\/\/[^\s<>&"']+/g, function (m) {
			return '<a href="' + m + '" rel="noopener noreferrer nofollow">' + m + '</a>';
		});
		s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
		s = s.replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>');
		s = s.replace(/_([^_\n]+)_/g, '<em>$1</em>');
		return s.replace(/\n/g, '<br>');
	};

	var FONT_PROPS = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle',
		'lineHeight', 'letterSpacing', 'wordSpacing', 'fontKerning',
		'textTransform', 'tabSize'];

	var attach = function (ta) {
		var stack = document.createElement('div');
		stack.className = 'kzc-cm-stack';
		var paint = document.createElement('div');
		paint.className = 'kzc-cm-paint';
		paint.setAttribute('aria-hidden', 'true');
		ta.parentNode.insertBefore(stack, ta);
		stack.appendChild(paint);
		stack.appendChild(ta);

		var syncGeom = function () {
			if (!ta.isConnected) return;
			var cs = getComputedStyle(ta);
			FONT_PROPS.forEach(function (p) {
				try { paint.style[p] = cs[p]; } catch (e) { /* unknown prop */ }
			});
			// Overlay the textarea's padding box exactly: clientWidth/Height
			// already exclude borders AND any visible scrollbar, so this also
			// keeps wrapping 1:1 when a scrollbar shrinks the content box.
			paint.style.top = cs.borderTopWidth;
			paint.style.left = cs.borderLeftWidth;
			paint.style.width = ta.clientWidth + 'px';
			paint.style.height = ta.clientHeight + 'px';
			paint.style.paddingTop = cs.paddingTop;
			paint.style.paddingRight = cs.paddingRight;
			paint.style.paddingBottom = cs.paddingBottom;
			paint.style.paddingLeft = cs.paddingLeft;
			paint.scrollTop = ta.scrollTop;
			paint.scrollLeft = ta.scrollLeft;
		};
		var repaint = function () {
			paint.innerHTML = html(ta.value);
			syncGeom();
		};
		ta.addEventListener('input', repaint);
		ta.addEventListener('scroll', syncGeom);
		if (window.ResizeObserver) {
			new ResizeObserver(function () { syncGeom(); }).observe(ta);
		}
		repaint();
		requestAnimationFrame(repaint); // re-measure once mounted & laid out
		return { stack: stack, paint: paint, repaint: repaint };
	};

	window.KZCChatPaint = { attach: attach, html: html, render: render };
})();
