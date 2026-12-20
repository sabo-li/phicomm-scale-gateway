Component({
  properties: {
    visible: { type: Boolean, value: false },
    metric: { type: Object, value: null },
    theme: { type: String, value: 'dark' }
  },
  data: {
    scrollTop: 0
  },
  observers: {
    'visible, metric'(visible) {
      if (visible) {
        this.setData({ scrollTop: 0 });
      }
    }
  },
  methods: {
    onClose() {
      this.triggerEvent('close');
    },
    noop() {}
  }
});
