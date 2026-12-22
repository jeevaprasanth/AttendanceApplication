import React, { useId } from 'react';
import CenteredModal from './CenteredModal.jsx';

export default function ModalDialog({ open, onClose, title, subtitle, icon = null, children, maxWidth = 'max-w-xl' }) {
  const titleId = useId();

  return (
    <CenteredModal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={icon}
      titleId={titleId}
      closeOnBackdrop={false}
      maxWidthClass={maxWidth}
    >
      <div className="p-5 sm:p-6">
        {children}
      </div>
    </CenteredModal>
  );
}
