import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AuthService, StaffUser, UserRole } from '../../services/auth.service';
import { StaffNav } from '../staff-nav/staff-nav';
import { TickerService } from '../../services/ticker';
import { PreventDoubleClickDirective } from '../../directives/prevent-double-click';
import { InvalidForm } from '../../directives/invalid-form';
import { CoffeeOrder, OrderStatus } from '../delivery-orders/delivery-orders';

interface NewsRecord {
  _id: string;
  title: string;
  category: string;
  date: string;
  readTime: string;
  content: string;
  author: string;
  status?: 'draft' | 'published';
}

export interface RoleDefinition {
  _id?: string;
  key: string;
  label: string;
  description: string;
  portalAccess: 'news' | 'delivery' | 'admin' | 'store';
  isBuiltIn: boolean;
}

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, StaffNav, PreventDoubleClickDirective, InvalidForm],
  templateUrl: './admin-dashboard.html'
})
export class AdminDashboard implements OnInit {
  private http = inject(HttpClient);
  auth = inject(AuthService);
  tickerService = inject(TickerService);

  activeTab = signal<'orders' | 'users' | 'news' | 'roles'>('users');
  newsStatusFilter = signal<'all' | 'draft' | 'published'>('all');
  feedbackMsg = signal<string>('');
  errorMsg = signal<string>('');

  // Coffee Orders Management State
  orders = signal<CoffeeOrder[]>([]);
  loadingOrders = signal<boolean>(false);
  orderStatusFilter = signal<string>('All');
  updatingOrderId = signal<string | null>(null);
  readonly orderStatuses: OrderStatus[] = [
    'Confirmed',
    'Prepared',
    'On the Way',
    'Delivered',
    'Cancelled'
  ];

  filteredOrders = computed(() => {
    const status = this.orderStatusFilter();
    if (status === 'All') return this.orders();
    return this.orders().filter((o) => o.status === status);
  });

  // Dynamic Assignable Roles (Backend hides 'admin' & 'super_admin' from regular admins)
  availableRoles = signal<RoleDefinition[]>([
    {
      key: 'journalist',
      label: 'Journalist (Can post news)',
      description: 'Publishes and manages coffee news articles',
      portalAccess: 'news',
      isBuiltIn: true
    },
    {
      key: 'delivery',
      label: 'Delivery Rider (Can manage deliveries)',
      description: 'Manages and delivers coffee orders',
      portalAccess: 'delivery',
      isBuiltIn: true
    },
    {
      key: 'client',
      label: 'Client (Customer)',
      description: 'Standard coffee store customer',
      portalAccess: 'store',
      isBuiltIn: true
    }
  ]);

  newRoleForm = {
    label: '',
    description: '',
    portalAccess: 'store' as 'news' | 'delivery' | 'admin' | 'store'
  };
  savingRole = signal<boolean>(false);

  // Staff Management State
  users = signal<StaffUser[]>([]);
  editingUserId = signal<string | null>(null);
  savingUser = signal<boolean>(false);
  userForm = {
    name: '',
    email: '',
    phone: '',
    role: 'journalist' as UserRole,
    password: ''
  };

  // News Management State (Includes Drafts & Published)
  articles = signal<NewsRecord[]>([]);
  editingArticleId = signal<string | null>(null);
  savingArticle = signal<boolean>(false);
  articleForm = {
    title: '',
    category: 'Market Report',
    readTime: '3 min read',
    author: '',
    content: '',
    status: 'published' as 'draft' | 'published'
  };

  draftCount = computed(() =>
    this.articles().filter((a) => a.status === 'draft').length
  );

  publishedCount = computed(() =>
    this.articles().filter((a) => a.status !== 'draft').length
  );

  filteredArticles = computed(() => {
    const filter = this.newsStatusFilter();
    if (filter === 'draft') {
      return this.articles().filter((a) => a.status === 'draft');
    }
    if (filter === 'published') {
      return this.articles().filter((a) => a.status !== 'draft');
    }
    return this.articles();
  });

  saleNumberInput = signal<number>(9);
  saleDateInput = signal<string>('');
  gradePriceInputs: Record<string, number | null> = {
    AA: null,
    AB: null,
    PB: null,
    C: null,
    E: null,
    TT: null
  };
  savingSale = signal<boolean>(false);
  saleMessage = signal<string>('');
  saleError = signal<string>('');

  ngOnInit(): void {
    this.loadRoles();
    this.loadUsers();
    this.loadArticles();
    this.loadOrders();
  }

  submitNceSaleUpdate(): void {
    if (this.savingSale()) return;
    this.saleMessage.set('');
    this.saleError.set('');
    this.savingSale.set(true);

    this.tickerService
      .updateSale({
        saleNumber: this.saleNumberInput(),
        saleDate: this.saleDateInput(),
        prices: this.gradePriceInputs
      })
      .subscribe({
        next: (updated) => {
          this.tickerService.ticker.set(updated);
          this.savingSale.set(false);
          this.saleMessage.set(
            `Ticker updated to Sale ${updated.latestSaleNumber}. Untraded grades carried over automatically.`
          );
          this.saleNumberInput.set(updated.latestSaleNumber + 1);
          this.gradePriceInputs = { AA: null, AB: null, PB: null, C: null, E: null, TT: null };
        },
        error: (err) => {
          this.savingSale.set(false);
          this.saleError.set(err.error?.message || 'Could not update NCE sale ticker.');
        }
      });
  }

  private clearAlerts(): void {
    this.feedbackMsg.set('');
    this.errorMsg.set('');
  }

  // --- COFFEE ORDERS MANAGEMENT ---
  loadOrders(): void {
    this.loadingOrders.set(true);
    this.http.get<CoffeeOrder[]>(`${this.auth.getApiBase()}/orders`).subscribe({
      next: (data) => {
        this.orders.set(data);
        this.loadingOrders.set(false);
      },
      error: (err) => {
        this.loadingOrders.set(false);
        this.errorMsg.set(err.error?.message || 'Failed to load coffee orders.');
      }
    });
  }

  updateOrderStatus(order: CoffeeOrder, nextStatus: OrderStatus): void {
    if (order.status === nextStatus || this.updatingOrderId() === order._id) return;
    this.clearAlerts();
    this.updatingOrderId.set(order._id);

    this.http
      .patch<CoffeeOrder>(`${this.auth.getApiBase()}/orders/${order._id}/status`, {
        status: nextStatus
      })
      .subscribe({
        next: (updated) => {
          this.updatingOrderId.set(null);
          this.orders.update((list) => list.map((o) => (o._id === order._id ? updated : o)));
          this.feedbackMsg.set(`Order ${updated.orderNumber} updated to "${updated.status}".`);
        },
        error: (err) => {
          this.updatingOrderId.set(null);
          this.errorMsg.set(err.error?.message || 'Failed to update order status.');
        }
      });
  }

  deleteOrder(order: CoffeeOrder): void {
    if (!confirm(`Delete order ${order.orderNumber} for ${order.customer.fullName}?`)) return;
    this.clearAlerts();

    this.http.delete(`${this.auth.getApiBase()}/orders/${order._id}`).subscribe({
      next: () => {
        this.orders.update((list) => list.filter((o) => o._id !== order._id));
        this.feedbackMsg.set(`Deleted order ${order.orderNumber}.`);
      },
      error: (err) => this.errorMsg.set(err.error?.message || 'Failed to delete order.')
    });
  }

  getOrderBadgeClasses(status: string): string {
    switch (status) {
      case 'Confirmed':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'Prepared':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'On the Way':
        return 'bg-purple-100 text-purple-800 border-purple-200';
      case 'Delivered':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'Cancelled':
        return 'bg-red-100 text-red-800 border-red-200';
      default:
        return 'bg-gray-100 text-gray-700 border-gray-200';
    }
  }

  // --- ROLE DEFINITIONS (SUPER ADMIN) ---
  loadRoles(): void {
    this.http.get<RoleDefinition[]>(`${this.auth.getApiBase()}/users/roles`).subscribe({
      next: (roles) => this.availableRoles.set(roles),
      error: () => {}
    });
  }

  createCustomRole(): void {
    if (this.savingRole()) return;
    this.clearAlerts();
    if (!this.newRoleForm.label.trim()) {
      this.errorMsg.set('Please enter a name for the new role.');
      return;
    }

    this.savingRole.set(true);
    this.http.post<RoleDefinition>(`${this.auth.getApiBase()}/users/roles`, this.newRoleForm).subscribe({
      next: (created) => {
        this.savingRole.set(false);
        this.availableRoles.update((list) => [...list, created]);
        this.feedbackMsg.set(`Defined new role "${created.label}".`);
        this.newRoleForm = { label: '', description: '', portalAccess: 'store' };
      },
      error: (err) => {
        this.savingRole.set(false);
        this.errorMsg.set(err.error?.message || 'Failed to define custom role.');
      }
    });
  }

  deleteCustomRole(role: RoleDefinition): void {
    if (!role._id || role.isBuiltIn) return;
    if (!confirm(`Delete custom role "${role.label}"? Users with this role will revert to Client.`)) return;

    this.clearAlerts();
    this.http.delete(`${this.auth.getApiBase()}/users/roles/${role._id}`).subscribe({
      next: () => {
        this.availableRoles.update((list) => list.filter((r) => r._id !== role._id));
        this.loadUsers();
        this.feedbackMsg.set(`Deleted custom role "${role.label}".`);
      },
      error: (err) => this.errorMsg.set(err.error?.message || 'Failed to delete custom role.')
    });
  }

  // --- STAFF USER CRUD ---
  loadUsers(): void {
    this.http.get<StaffUser[]>(`${this.auth.getApiBase()}/users`).subscribe({
      next: (data) => this.users.set(data),
      error: (err) => this.errorMsg.set(err.error?.message || 'Failed to load staff accounts.')
    });
  }

  startEditUser(user: StaffUser): void {
    this.clearAlerts();
    this.editingUserId.set(user.id || user._id || null);
    this.userForm = {
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      role: user.role,
      password: ''
    };
  }

  resetUserForm(): void {
    this.editingUserId.set(null);
    this.userForm = { name: '', email: '', phone: '', role: 'journalist', password: '' };
  }

  saveUser(): void {
    if (this.savingUser()) return;
    this.clearAlerts();
    const editId = this.editingUserId();

    if (editId) {
      this.savingUser.set(true);
      this.http.put<StaffUser>(`${this.auth.getApiBase()}/users/${editId}`, this.userForm).subscribe({
        next: (updated) => {
          this.savingUser.set(false);
          this.users.update((list) =>
            list.map((u) => ((u.id || u._id) === editId ? updated : u))
          );
          this.feedbackMsg.set(`Updated ${updated.name}'s account.`);
          this.resetUserForm();
        },
        error: (err) => {
          this.savingUser.set(false);
          this.errorMsg.set(err.error?.message || 'Failed to update user.');
        }
      });
    } else {
      if (!this.userForm.password || this.userForm.password.length < 6) {
        this.errorMsg.set('Password must be at least 6 characters for new accounts.');
        return;
      }
      this.savingUser.set(true);
      this.http.post<StaffUser>(`${this.auth.getApiBase()}/users`, this.userForm).subscribe({
        next: (created) => {
          this.savingUser.set(false);
          this.users.update((list) => [created, ...list]);
          this.feedbackMsg.set(`Created ${created.role} account for ${created.name}.`);
          this.resetUserForm();
        },
        error: (err) => {
          this.savingUser.set(false);
          this.errorMsg.set(err.error?.message || 'Failed to create user.');
        }
      });
    }
  }

  deleteUser(user: StaffUser): void {
    const userId = user.id || user._id;
    if (!userId) return;
    if (!confirm(`Remove ${user.name} (${user.role})?`)) return;

    this.clearAlerts();
    this.http.delete(`${this.auth.getApiBase()}/users/${userId}`).subscribe({
      next: () => {
        this.users.update((list) => list.filter((u) => (u.id || u._id) !== userId));
        this.feedbackMsg.set(`Deleted user ${user.name}.`);
      },
      error: (err) => this.errorMsg.set(err.error?.message || 'Could not delete user.')
    });
  }

  // --- NEWS ARTICLE & DRAFT CRUD ---
  loadArticles(): void {
    this.http.get<NewsRecord[]>(`${this.auth.getApiBase()}/news/manage`).subscribe({
      next: (data) => this.articles.set(data),
      error: (err) => this.errorMsg.set(err.error?.message || 'Failed to load news posts.')
    });
  }

  startEditArticle(article: NewsRecord): void {
    this.clearAlerts();
    this.editingArticleId.set(article._id);
    this.articleForm = {
      title: article.title,
      category: article.category,
      readTime: article.readTime,
      author: article.author,
      content: article.content,
      status: article.status === 'draft' ? 'draft' : 'published'
    };
  }

  cancelEditArticle(): void {
    this.editingArticleId.set(null);
  }

  saveArticleEdit(): void {
    const id = this.editingArticleId();
    if (!id || this.savingArticle()) return;
    this.clearAlerts();
    this.savingArticle.set(true);

    this.http.put<NewsRecord>(`${this.auth.getApiBase()}/news/${id}`, this.articleForm).subscribe({
      next: (updated) => {
        this.savingArticle.set(false);
        this.articles.update((list) => list.map((a) => (a._id === id ? updated : a)));
        this.feedbackMsg.set(
          updated.status === 'draft'
            ? 'Saved updates as Draft.'
            : 'Article updated and published live.'
        );
        this.editingArticleId.set(null);
      },
      error: (err) => {
        this.savingArticle.set(false);
        this.errorMsg.set(err.error?.message || 'Failed to update article.');
      }
    });
  }

  publishDraft(article: NewsRecord): void {
    if (this.savingArticle()) return;
    this.clearAlerts();
    this.savingArticle.set(true);

    this.http
      .put<NewsRecord>(`${this.auth.getApiBase()}/news/${article._id}`, { status: 'published' })
      .subscribe({
        next: (updated) => {
          this.savingArticle.set(false);
          this.articles.update((list) => list.map((a) => (a._id === article._id ? updated : a)));
          this.feedbackMsg.set(`Published "${updated.title}" live.`);
        },
        error: (err) => {
          this.savingArticle.set(false);
          this.errorMsg.set(err.error?.message || 'Could not publish draft.');
        }
      });
  }

  deleteArticle(article: NewsRecord): void {
    if (!confirm(`Delete "${article.title}"?`)) return;
    this.clearAlerts();
    this.http.delete(`${this.auth.getApiBase()}/news/${article._id}`).subscribe({
      next: () => {
        this.articles.update((list) => list.filter((a) => a._id !== article._id));
        this.feedbackMsg.set('Article deleted.');
      },
      error: (err) => this.errorMsg.set(err.error?.message || 'Failed to delete article.')
    });
  }
}
