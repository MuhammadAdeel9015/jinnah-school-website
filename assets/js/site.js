const menuToggle = document.querySelector('.menu-toggle');
const navigation = document.querySelector('.main-nav');

async function submitApiForm(form, path, payload, successMessage) {
  const status = form.querySelector('.form-status');
  const submitButton = form.querySelector('[type="submit"]');
  if (!status || !submitButton) return false;

  status.textContent = 'Submitting…';
  status.classList.remove('is-error', 'is-warning');
  submitButton.disabled = true;
  form.setAttribute('aria-busy', 'true');

  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = response.status === 429
        ? 'Too many submissions. Please wait a while and try again.'
        : response.status === 503
          ? 'Submissions are temporarily unavailable. Please try again later.'
          : result?.error?.code === 'VALIDATION_ERROR'
            ? 'Please check the form details and try again.'
            : 'We could not submit your form. Please try again later.';
      status.classList.add('is-error');
      return false;
    }

    form.reset();
    status.textContent = successMessage;
    return true;
  } catch {
    status.textContent = 'We could not reach the school server. Please try again later.';
    status.classList.add('is-error');
    return false;
  } finally {
    submitButton.disabled = false;
    form.removeAttribute('aria-busy');
  }
}

if (menuToggle && navigation) {
  menuToggle.addEventListener('click', () => {
    const isOpen = navigation.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(isOpen));
  });

  navigation.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      navigation.classList.remove('open');
      menuToggle.setAttribute('aria-expanded', 'false');
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      navigation.classList.remove('open');
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.focus();
    }
  });
}

const revealTargets = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  revealTargets.forEach((target) => observer.observe(target));
} else {
  revealTargets.forEach((target) => target.classList.add('is-visible'));
}

const heroSlideshow = document.querySelector('.hero-slideshow');
if (heroSlideshow) {
  const slides = Array.from(heroSlideshow.querySelectorAll('.hero-slide'));
  const dots = Array.from(document.querySelectorAll('.hero-slide-dot'));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let activeIndex = Math.max(0, slides.findIndex((slide) => slide.classList.contains('is-active')));
  let isPaused = reducedMotion.matches;
  let rotationTimer = null;

  function stopRotation() {
    if (rotationTimer !== null) {
      window.clearInterval(rotationTimer);
      rotationTimer = null;
    }
  }

  function showSlide(index) {
    activeIndex = (index + slides.length) % slides.length;
    slides.forEach((slide, slideIndex) => {
      slide.classList.toggle('is-active', slideIndex === activeIndex);
    });
    dots.forEach((dot, dotIndex) => {
      dot.setAttribute('aria-pressed', String(dotIndex === activeIndex));
    });
  }

  function startRotation() {
    stopRotation();
    if (!isPaused && !document.hidden && slides.length > 1) {
      rotationTimer = window.setInterval(() => showSlide(activeIndex + 1), 6000);
    }
  }

  if (slides.length > 1) {
    dots.forEach((dot) => {
      dot.addEventListener('click', () => {
        showSlide(Number(dot.dataset.slideTo));
        startRotation();
      });
    });

    document.addEventListener('visibilitychange', startRotation);
    startRotation();
  }
}

const filterButtons = document.querySelectorAll('.filter-button');
const galleryItems = document.querySelectorAll('.gallery-item[data-category]');

const reviewForm = document.querySelector('#review-form');
if (reviewForm) {
  const status = reviewForm.querySelector('.review-form-status');
  const feedback = reviewForm.querySelector('[name="feedback"]');
  const ratingInputs = Array.from(reviewForm.querySelectorAll('[name="rating"]'));
  const ratingLabels = ratingInputs.map((input) => reviewForm.querySelector(`label[for="${input.id}"]`));
  const ratingGroup = reviewForm.querySelector('.review-star-rating');

  function updateRating(value) {
    ratingLabels.forEach((label, index) => {
      label.classList.toggle('is-active', index < Number(value));
    });
  }

  ratingInputs.forEach((input) => {
    input.addEventListener('change', () => updateRating(input.value));
    input.addEventListener('focus', () => updateRating(input.value));
    input.addEventListener('blur', () => {
      updateRating(reviewForm.querySelector('[name="rating"]:checked')?.value || 0);
    });
  });

  ratingLabels.forEach((label, index) => {
    label.addEventListener('pointerenter', () => updateRating(index + 1));
  });
  ratingGroup?.addEventListener('pointerleave', () => {
    updateRating(reviewForm.querySelector('[name="rating"]:checked')?.value || 0);
  });

  reviewForm.addEventListener('invalid', () => {
    status.textContent = 'Please complete all required fields and choose a star rating.';
    status.classList.add('is-error');
    status.classList.remove('is-warning');
  }, true);

  reviewForm.addEventListener('input', (event) => {
    event.target.setCustomValidity('');
    status.textContent = '';
    status.classList.remove('is-error', 'is-warning');
  });

  reviewForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    status.textContent = '';
    status.classList.remove('is-error', 'is-warning');

    const name = reviewForm.querySelector('[name="name"]');
    const title = reviewForm.querySelector('[name="title"]');
    const textFields = [name, title, feedback];
    const markupField = textFields.find((field) => /<\/?[a-z][^>]*>/i.test(field.value));

    if (name.value.trim().length < 2) {
      name.setCustomValidity('Please enter a name with at least two characters.');
      name.reportValidity();
      status.textContent = 'Please enter a valid name.';
      status.classList.add('is-error');
      return;
    }

    if (feedback.value.trim().length < 10) {
      feedback.setCustomValidity('Please enter at least 10 characters of feedback.');
      feedback.reportValidity();
      status.textContent = 'Please write at least 10 characters of feedback.';
      status.classList.add('is-error');
      return;
    }

    if (markupField) {
      markupField.setCustomValidity('HTML tags are not allowed.');
      markupField.reportValidity();
      status.textContent = 'Please remove HTML tags; reviews must be plain text.';
      status.classList.add('is-error');
      return;
    }

    const submitted = await submitApiForm(reviewForm, '/api/reviews', {
      name: name.value,
      relationship: reviewForm.querySelector('[name="relationship"]').value,
      rating: Number(reviewForm.querySelector('[name="rating"]:checked').value),
      title: title.value,
      feedback: feedback.value
    }, 'Thank you. Your review is now public.');
    if (submitted) updateRating(0);
  });
}

filterButtons.forEach((button) => {
  button.addEventListener('click', () => {
    filterButtons.forEach((item) => {
      item.classList.remove('active');
      item.setAttribute('aria-pressed', 'false');
    });
    button.classList.add('active');
    button.setAttribute('aria-pressed', 'true');
    const category = button.dataset.filter;
    galleryItems.forEach((item) => {
      item.hidden = category !== 'all' && item.dataset.category !== category;
    });
  });
});

const lightbox = document.querySelector('.lightbox');
const lightboxImage = document.querySelector('.lightbox img');
const lightboxCaption = document.querySelector('.lightbox figcaption');
let lastGalleryTrigger = null;

galleryItems.forEach((item) => {
  item.addEventListener('click', () => {
    if (!lightbox || !lightboxImage) return;
    lastGalleryTrigger = item;
    const image = item.querySelector('img');
    lightboxImage.src = image.src;
    lightboxImage.alt = image.alt;
    if (lightboxCaption) lightboxCaption.textContent = item.querySelector('span')?.textContent || image.alt;
    lightbox.classList.add('open');
    lightbox.setAttribute('aria-hidden', 'false');
    lightbox.querySelector('.lightbox-close')?.focus();
  });
});

function closeLightbox() {
  if (!lightbox) return;
  lightbox.classList.remove('open');
  lightbox.setAttribute('aria-hidden', 'true');
  if (lastGalleryTrigger) lastGalleryTrigger.focus();
}

if (lightbox) {
  lightbox.querySelector('.lightbox-close')?.addEventListener('click', closeLightbox);
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) closeLightbox();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && lightbox.classList.contains('open')) closeLightbox();
  });
}

document.querySelectorAll('[data-api-form]').forEach((form) => {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    const kind = form.dataset.apiForm;
    const payload = { kind, ...values };
    await submitApiForm(form, '/api/inquiries', payload, 'Thank you. Your enquiry has been sent to the school.');
  });
});

const reviewList = document.querySelector('#review-list');
if (reviewList) {
  const emptyState = document.querySelector('#review-empty-state');
  const listStatus = document.querySelector('#review-list-status');
  const countElement = document.querySelector('#review-count');
  const countCaption = document.querySelector('#review-count-caption');
  const averageElement = document.querySelector('#review-average');
  const averageCaption = document.querySelector('#review-average-caption');

  function renderReview(review) {
    const card = document.createElement('article');
    card.className = 'review-card';

    const stars = document.createElement('p');
    stars.className = 'stars';
    stars.setAttribute('aria-label', `${review.rating} out of 5 stars`);
    stars.textContent = '★'.repeat(review.rating);
    card.append(stars);

    if (review.title) {
      const title = document.createElement('h3');
      title.textContent = review.title;
      card.append(title);
    }

    const quote = document.createElement('blockquote');
    quote.textContent = review.feedback;
    card.append(quote);

    const attribution = document.createElement('cite');
    attribution.textContent = `${review.name} · ${review.relationship}`;
    card.append(attribution);
    return card;
  }

  async function loadPublicReviews() {
    try {
      const response = await fetch('/api/reviews?limit=50');
      if (!response.ok) throw new Error('Review list unavailable');
      const result = await response.json();
      const data = result && result.data;
      if (!data || !Array.isArray(data.items) || !data.statistics) {
        throw new Error('Invalid review list response');
      }

      const { publishedCount, averageRating, ratingCounts } = data.statistics;
      countElement.textContent = String(publishedCount);
      countCaption.textContent = publishedCount === 1 ? '1 public review' : `${publishedCount} public reviews`;
      averageElement.textContent = averageRating === null ? '—' : Number(averageRating).toFixed(1);
      averageCaption.textContent = publishedCount ? 'Based on public reviews' : 'No ratings yet';

      document.querySelectorAll('.review-distribution-row[data-rating]').forEach((row) => {
        const rating = Number(row.dataset.rating);
        const count = Number(ratingCounts[rating] || 0);
        row.querySelector('strong').textContent = String(count);
        row.querySelector('.review-distribution-bar span').style.width =
          `${publishedCount ? (count / publishedCount) * 100 : 0}%`;
      });

      const fragment = document.createDocumentFragment();
      data.items.forEach((review) => fragment.append(renderReview(review)));
      reviewList.replaceChildren(fragment);
      emptyState.hidden = data.items.length > 0;
      listStatus.textContent = '';
    } catch {
      emptyState.hidden = true;
      listStatus.textContent = 'Public reviews are unavailable right now. Please try again later.';
      countCaption.textContent = 'Reviews could not be loaded';
      averageCaption.textContent = 'Ratings could not be loaded';
    }
  }

  loadPublicReviews();
}
