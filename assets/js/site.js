const menuToggle = document.querySelector('.menu-toggle');
const navigation = document.querySelector('.main-nav');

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

  reviewForm.addEventListener('submit', (event) => {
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

    status.textContent = 'This site is not connected to a secure reviews backend, so your review was not submitted or saved. Please contact the school to share your feedback for now.';
    status.classList.add('is-warning');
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

document.querySelectorAll('[data-demo-form]').forEach((form) => {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const status = form.querySelector('.form-status');
    if (status) {
      status.textContent = 'Thank you. This demonstration form is not yet connected to a sending service.';
    }
  });
});
