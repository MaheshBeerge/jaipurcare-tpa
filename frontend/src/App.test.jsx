import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import App from './App';

describe('JaipurCare TPA App', () => {
  it('renders login page with demo account buttons when unauthenticated', () => {
    render(<App />);
    expect(screen.getByText(/Clinic & E-Prescription Portal/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /TPA Admin/i })).toBeInTheDocument();
  });
});
