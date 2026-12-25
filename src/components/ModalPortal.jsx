import { createPortal } from 'react-dom';

// Ancestors using backdrop-filter (search-card, results-card, feature-nav, ...)
// establish a new containing block for position:fixed descendants — so a
// modal-backdrop rendered in the normal tree ends up "fixed" relative to that
// ancestor's box instead of the viewport. That's invisible for short content,
// but once a container grows tall (e.g. an unpaginated 289-row contact table)
// the "fixed" backdrop stretches to the container's full height and the modal
// itself lands far below the visible viewport. Portalling to document.body
// sidesteps ancestor containing-block effects entirely.
export default function ModalPortal({ children }) {
  return createPortal(children, document.body);
}
