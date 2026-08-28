import React from 'react';
import { Order, Lang } from '../types';
import { InvoicePage } from './InvoicePage';

interface TaxInvoiceModalProps {
  order: Order;
  lang: Lang;
  onClose: () => void;
}

export const TaxInvoiceModal: React.FC<TaxInvoiceModalProps> = ({ order, lang, onClose }) => {
  return (
    <div className="fixed inset-0 z-[999999] bg-slate-900 overflow-y-auto animate-fadeIn">
      <InvoicePage
        order={order}
        lang={lang}
        onBack={onClose}
      />
    </div>
  );
};
