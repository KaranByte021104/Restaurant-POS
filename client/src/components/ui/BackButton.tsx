import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { Button } from './Button';

interface BackButtonProps {
  fallback: string;
  label?: string;
}

export function BackButton({ fallback, label = 'Back' }: BackButtonProps) {
  const navigate = useNavigate();

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallback);
    }
  };

  return (
    <div className="mb-4">
      <Button 
        variant="ghost" 
        size="sm" 
        onClick={handleBack} 
        className="flex items-center gap-2 -ml-2 text-gray-600 hover:text-gray-900"
      >
        <ChevronLeft className="w-4 h-4" />
        <span>{label}</span>
      </Button>
    </div>
  );
}
