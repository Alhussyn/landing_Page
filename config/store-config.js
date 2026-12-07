((root, factory) => {
  const config = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = config;
  } else {
    root.DVTCH_CONFIG = config;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const originalPrice = 900;
  const discountPercent = 25;
  const finalPrice = 675;
  const deliveryFee = 20;

  return {
    brand: {
      name: 'DVTCH',
      fullName: 'DVTCH Clothing Company',
      tagline: 'Minimal. Modern. Timeless.',
      statement: "DVTCH is more than clothing, it's a statement.",
      country: 'Egypt',
      facebookUrl: 'https://www.facebook.com/share/1DjHXNmEdQ/',
      tiktokUrl: 'https://www.tiktok.com/@dvtch_911?_r=1&_t=ZS-9BtApOlcDUS',
      brandBoardImage: '/assets/products/brand/dvtch-brand-identity.jpeg',
      markSvg: '/creative/sources/dvtch-mark.svg'
    },
    pricing: {
      currency: 'EGP',
      originalPrice,
      discountPercent,
      finalPrice,
      savingsPerUnit: originalPrice - finalPrice,
      deliveryFee,
      singleItemTotal: finalPrice + deliveryFee
    },
    product: {
      id: 'dvtch-1973-hoodie',
      name: 'DVTCH 1973 / SPEED 77 Hoodie',
      eyebrow: 'Drop 01 · Signature Fleece Collection',
      subtitle: 'Heavyweight Cotton Fleece · 1973 Chest & SPEED 77 Back Print',
      description:
        'Tailored for a structured, relaxed drape in soft brushed cotton fleece. Finished with the distressed 1973 chest screenprint, bold SPEED 77 back graphic, double-lined hood, and matte-tipped drawcords.',
      highlights: [
        'Heavyweight brushed interior cotton fleece',
        'Crisp 1973 chest and SPEED 77 back graphics',
        'Double-layered structured hood with matte-tipped drawcords',
        'Ribbed cuffs and hem with roomy kangaroo pocket'
      ],
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      sizeGuide: [
        { size: 'S', chest: '112 cm', length: '68 cm', shoulder: '53 cm' },
        { size: 'M', chest: '118 cm', length: '71 cm', shoulder: '55 cm' },
        { size: 'L', chest: '124 cm', length: '74 cm', shoulder: '57 cm' },
        { size: 'XL', chest: '130 cm', length: '76 cm', shoulder: '59 cm' },
        { size: 'XXL', chest: '136 cm', length: '78 cm', shoulder: '61 cm' }
      ],
      colors: [
        {
          id: 'white',
          name: 'White',
          displayName: 'Chalk White',
          swatch: '#F3EFE6',
          swatchBorder: '#CFC8BC',
          badge: 'Clean Contrast',
          toneNote: 'Warm chalk-white fleece with crisp charcoal chest print & dark navy SPEED 77 back.',
          images: [
            {
              src: '/assets/products/white/01-studio-front.jpeg',
              label: 'Studio Front',
              alt: 'DVTCH 1973 Hoodie in White — studio front view'
            },
            {
              src: '/assets/products/white/02-street-back.jpeg',
              label: 'Back — SPEED 77',
              alt: 'DVTCH 1973 Hoodie in White — street back view showing SPEED 77 print'
            },
            {
              src: '/assets/products/white/03-front-print-detail.jpeg',
              label: '1973 Print Detail',
              alt: 'DVTCH 1973 Hoodie in White — close-up of 1973 chest print and drawcords'
            },
            {
              src: '/assets/products/white/04-back-print-detail.jpeg',
              label: 'SPEED 77 Graphic',
              alt: 'DVTCH 1973 Hoodie in White — close-up of SPEED 77 back graphic'
            }
          ]
        },
        {
          id: 'black',
          name: 'Black',
          displayName: 'Obsidian Black',
          swatch: '#141517',
          swatchBorder: '#2E3136',
          badge: 'Bestseller',
          toneNote: 'Deep jet-black fleece with tonal silver-white 1973 front and neon-yellow tagged SPEED 77 back.',
          images: [
            {
              src: '/assets/products/black/01-studio-front.png',
              label: 'Studio Front',
              alt: 'DVTCH 1973 Hoodie in Black — studio model front view'
            },
            {
              src: '/assets/products/black/02-street-back.jpeg',
              label: 'Back — SPEED 77',
              alt: 'DVTCH 1973 Hoodie in Black — street back view showing SPEED 77 print'
            },
            {
              src: '/assets/products/black/03-street-front.jpeg',
              label: 'Street Front',
              alt: 'DVTCH 1973 Hoodie in Black — outdoor street front view'
            },
            {
              src: '/assets/products/black/04-lifestyle-seated.png',
              label: 'Lifestyle Look',
              alt: 'DVTCH 1973 Hoodie in Black — café lifestyle seated view'
            },
            {
              src: '/assets/products/black/05-flatlay-front.png',
              label: 'Flatlay View',
              alt: 'DVTCH 1973 Hoodie in Black — studio flatlay front view'
            },
            {
              src: '/assets/products/black/06-studio-angled.png',
              label: '3/4 Form Shot',
              alt: 'DVTCH 1973 Hoodie in Black — 3/4 angled product shot'
            }
          ]
        },
        {
          id: 'gray',
          name: 'Gray',
          displayName: 'Graphite Gray',
          swatch: '#42464B',
          swatchBorder: '#2C2F33',
          badge: 'Studio Pick',
          toneNote: 'Smoked charcoal-gray fleece balancing tonal depth with sharp monochrome print.',
          images: [
            {
              src: '/assets/products/gray/01-studio-front.jpeg',
              label: 'Studio Front',
              alt: 'DVTCH 1973 Hoodie in Gray — studio front view'
            },
            {
              src: '/assets/products/gray/02-studio-back.jpeg',
              label: 'Back — SPEED 77',
              alt: 'DVTCH 1973 Hoodie in Gray — studio back view showing SPEED 77 print'
            },
            {
              src: '/assets/products/gray/03-front-print-detail.jpeg',
              label: '1973 Print Detail',
              alt: 'DVTCH 1973 Hoodie in Gray — close-up of 1973 chest print'
            },
            {
              src: '/assets/products/gray/04-back-print-detail.jpeg',
              label: 'SPEED 77 Graphic',
              alt: 'DVTCH 1973 Hoodie in Gray — close-up of SPEED 77 back print'
            }
          ]
        },
        {
          id: 'green',
          name: 'Green',
          displayName: 'Olive Sage Green',
          swatch: '#55614C',
          swatchBorder: '#3E4837',
          badge: 'Limited Drop',
          toneNote: 'Earth-toned olive green fleece finished with washed slate graphics and amber-yellow script.',
          images: [
            {
              src: '/assets/products/green/01-studio-front.png',
              label: 'Studio Ghost',
              alt: 'DVTCH 1973 Hoodie in Green — studio front product view'
            },
            {
              src: '/assets/products/green/02-street-walk.jpeg',
              label: 'Street Front',
              alt: 'DVTCH 1973 Hoodie in Green — model walking street view'
            },
            {
              src: '/assets/products/green/04-street-back.jpeg',
              label: 'Back — SPEED 77',
              alt: 'DVTCH 1973 Hoodie in Green — street back view showing SPEED 77 print'
            },
            {
              src: '/assets/products/green/03-brick-front.jpeg',
              label: 'Editorial Front',
              alt: 'DVTCH 1973 Hoodie in Green — brick wall editorial front'
            },
            {
              src: '/assets/products/green/05-steps-front.jpeg',
              label: 'Seated Look',
              alt: 'DVTCH 1973 Hoodie in Green — urban steps seated front'
            },
            {
              src: '/assets/products/green/06-concrete-back.jpeg',
              label: 'Side & Back Angle',
              alt: 'DVTCH 1973 Hoodie in Green — side profile showing back graphic'
            }
          ]
        }
      ]
    },
    governorates: [
      'Cairo',
      'Giza',
      'Alexandria',
      'Qalyubia',
      'Dakahlia',
      'Sharqia',
      'Gharbia',
      'Monufia',
      'Beheira',
      'Kafr El Sheikh',
      'Damietta',
      'Port Said',
      'Ismailia',
      'Suez',
      'Fayoum',
      'Beni Suef',
      'Minya',
      'Assiut',
      'Sohag',
      'Qena',
      'Luxor',
      'Aswan',
      'Red Sea',
      'New Valley',
      'Matrouh',
      'North Sinai',
      'South Sinai'
    ],
    paymentMethods: [
      {
        id: 'COD',
        label: 'CASH ON DELIVERY',
        sublabel: 'Pay when your order arrives.',
        badge: 'Pay on Arrival',
        requiresProof: false
      },
      {
        id: 'INSTAPAY',
        label: 'INSTAPAY TRANSFER',
        sublabel: 'Transfer the payment using InstaPay and upload your transaction screenshot.',
        badge: 'Bank Transfer',
        requiresProof: true
      },
      {
        id: 'MOBILE_WALLET',
        label: 'MOBILE WALLET',
        sublabel: 'Transfer using your mobile wallet and upload the transaction screenshot.',
        badge: 'E-Wallet',
        requiresProof: true
      }
    ],
    // Configurable trust, delivery, inspection, return/exchange, and support content.
    // Update the fields below to match your store's published policy terms.
    policies: {
      lastUpdated: 'Store Delivery & Exchange Terms',
      trustHighlights: [
        {
          id: 'secure-payment',
          icon: 'shield',
          title: 'Verified Payment Options',
          summary: 'Pay via Cash on Delivery, InstaPay, or Mobile Wallet with verified order confirmation.'
        },
        {
          id: 'nationwide-delivery',
          icon: 'truck',
          title: '20 EGP Nationwide Delivery',
          summary: 'Flat 20 EGP delivery across all 27 Egyptian governorates — no hidden surcharges.'
        },
        {
          id: 'inspection-policy',
          icon: 'eye',
          title: 'Inspection Upon Delivery',
          summary: 'Product inspection is available at delivery in accordance with the applicable delivery policy.'
        },
        {
          id: 'return-exchange',
          icon: 'refresh',
          title: 'Clear Return & Exchange Policy',
          summary: 'Transparent size exchange and return handling coordinated directly with Customer Support.'
        }
      ],
      deliveryPolicy: {
        heading: 'Delivery & Inspection Policy',
        feeLabel: '20 EGP flat rate across all Egyptian governorates',
        estimatedWindow: 'Delivery timing is confirmed upon dispatch (typically 2–5 business days by governorate).',
        inspectionClause:
          'Product inspection upon delivery is subject to the applicable courier and delivery policy. Packages must remain clean with original tags attached.',
        points: [
          'Flat 20 EGP nationwide shipping fee calculated automatically before order submission.',
          'Unique order tracking reference generated immediately upon order placement.',
          'Inspection upon delivery applies according to courier and applicable delivery policy terms.'
        ]
      },
      returnExchangePolicy: {
        heading: 'Return & Exchange Policy',
        configurableNote:
          'Review our return and exchange eligibility conditions below before completing your order.',
        points: [
          'Items requested for exchange or return must be unworn, unwashed, and include original DVTCH hangtags and packaging.',
          'Size exchanges and eligible return requests are coordinated directly through Customer Support using your order number.',
          'Approved refunds or adjustments follow the active store policy and original payment channel guidelines.'
        ]
      },
      support: {
        heading: 'Customer Support',
        availability: 'Daily · 10:00 AM – 10:00 PM (Cairo Time)',
        phone: '01124725092',
        email: 'support@dvtch.eg',
        responseTarget: 'Replies within 1 business day for order, sizing, or delivery inquiries',
        social: [
          { label: 'Facebook', url: 'https://www.facebook.com/share/1DjHXNmEdQ/' },
          { label: 'TikTok (@dvtch_911)', url: 'https://www.tiktok.com/@dvtch_911?_r=1&_t=ZS-9BtApOlcDUS' }
        ]
      }
    }
  };
});
