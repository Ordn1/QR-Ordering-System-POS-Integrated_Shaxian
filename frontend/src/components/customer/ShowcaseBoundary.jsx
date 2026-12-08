import { Component, Suspense } from 'react';

import { useUiStore } from '../../store/uiStore';

export default class ShowcaseBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    useUiStore.getState().declineShowcase();
  }

  render() {
    return this.state.failed ? null : (
      <Suspense fallback={null}>{this.props.children}</Suspense>
    );
  }
}
