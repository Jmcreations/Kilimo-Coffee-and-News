import { Component, OnInit, inject, signal, computed, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { StaffNav } from '../staff-nav/staff-nav';
import { AuthService } from '../../services/auth.service';
import { PreventDoubleClickDirective } from '../../directives/prevent-double-click';

const NEWS_AUTOSAVE_KEY = 'kilimo_news_autosave_draft';

export interface NewsArticleRecord {
  _id: string;
  title: string;
  category: string;
  content: string;
  author: string;
  date: string;
  readTime: string;
  image?: string;
  status: 'draft' | 'published';
  updatedAt?: string;
  createdAt?: string;
}

@Component({
  selector: 'app-post-news',
  standalone: true,
  imports: [CommonModule, FormsModule, StaffNav, PreventDoubleClickDirective],
  templateUrl: './post-news.html'
})
export class PostNews implements OnInit {
  private http = inject(HttpClient);
  auth = inject(AuthService);
  private platformId = inject(PLATFORM_ID);

  categories = [
    'Market Report',
    'Cooperative News',
    'Farming Innovation',
    'Trade Policies'
  ];

  // Editor State
  editingArticleId = signal<string | null>(null);
  editingArticleStatus = signal<'draft' | 'published' | null>(null);

  form = {
    title: '',
    category: 'Market Report',
    readTime: '',
    image: '',
    content: ''
  };

  // Submission & Auto-save Feedback
  submittingMode = signal<'draft' | 'published' | null>(null);
  autoSaveStatus = signal<string>('');
  feedbackMsg = signal<string>('');
  errorMsg = signal<string>('');

  // Newsroom List State (Drafts vs. Published)
  allArticles = signal<NewsArticleRecord[]>([]);
  loadingArticles = signal<boolean>(true);
  listTab = signal<'drafts' | 'published'>('drafts');

  draftArticles = computed(() =>
    this.allArticles().filter((a) => a.status === 'draft')
  );

  publishedArticles = computed(() =>
    this.allArticles().filter((a) => a.status !== 'draft')
  );

  wordCount = computed(() => {
    const words = this.form.content.trim().split(/\s+/).filter(Boolean);
    return words.length;
  });

  ngOnInit(): void {
    this.restoreLocalAutoSave();
    this.loadNewsroomArticles();
  }

  onFormFieldChange(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      const hasContent =
        this.form.title.trim().length > 0 ||
        this.form.content.trim().length > 0 ||
        this.form.image.trim().length > 0;

      if (!hasContent && !this.editingArticleId()) {
        localStorage.removeItem(NEWS_AUTOSAVE_KEY);
        this.autoSaveStatus.set('');
        return;
      }

      localStorage.setItem(
        NEWS_AUTOSAVE_KEY,
        JSON.stringify({
          editingArticleId: this.editingArticleId(),
          editingArticleStatus: this.editingArticleStatus(),
          form: this.form,
          savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        })
      );
      this.autoSaveStatus.set(
        `Draft progress auto-saved locally at ${new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit'
        })}`
      );
    } catch {}
  }

  private restoreLocalAutoSave(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      const raw = localStorage.getItem(NEWS_AUTOSAVE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.form) {
        this.form = { ...this.form, ...saved.form };
      }
      if (saved.editingArticleId) {
        this.editingArticleId.set(saved.editingArticleId);
        this.editingArticleStatus.set(saved.editingArticleStatus || 'draft');
      }
      if (saved.savedAt) {
        this.autoSaveStatus.set(`Restored unfinished work from ${saved.savedAt}`);
      }
    } catch {}
  }

  private clearLocalAutoSave(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    localStorage.removeItem(NEWS_AUTOSAVE_KEY);
    this.autoSaveStatus.set('');
  }

  loadNewsroomArticles(): void {
    this.loadingArticles.set(true);
    this.http.get<NewsArticleRecord[]>(`${this.auth.getApiBase()}/news/manage`).subscribe({
      next: (data) => {
        this.allArticles.set(data);
        this.loadingArticles.set(false);
      },
      error: (err) => {
        this.loadingArticles.set(false);
        this.errorMsg.set(err.error?.message || 'Failed to load newsroom articles.');
      }
    });
  }

  saveArticle(targetStatus: 'draft' | 'published'): void {
    // Hard double-click & duplicate submission lock
    if (this.submittingMode() !== null) return;

    this.feedbackMsg.set('');
    this.errorMsg.set('');

    if (!this.form.title.trim()) {
      this.errorMsg.set('Please enter an article headline before saving.');
      return;
    }

    if (targetStatus === 'published' && !this.form.content.trim()) {
      this.errorMsg.set('Please write the article body before publishing, or click "Save Draft".');
      return;
    }

    this.submittingMode.set(targetStatus);
    const authorName = this.auth.currentUser()?.name || 'Kilimo Coffee Editorial';
    const payload = {
      title: this.form.title.trim(),
      category: this.form.category,
      readTime: this.form.readTime.trim(),
      image: this.form.image.trim(),
      content: this.form.content.trim(),
      author: authorName,
      status: targetStatus
    };

    const editId = this.editingArticleId();
    const request$ = editId
      ? this.http.put<NewsArticleRecord>(`${this.auth.getApiBase()}/news/${editId}`, payload)
      : this.http.post<NewsArticleRecord>(`${this.auth.getApiBase()}/news`, payload);

    request$.subscribe({
      next: (saved) => {
        this.submittingMode.set(null);
        this.clearLocalAutoSave();

        if (editId) {
          this.allArticles.update((list) => list.map((a) => (a._id === editId ? saved : a)));
        } else {
          this.allArticles.update((list) => [saved, ...list]);
        }

        if (targetStatus === 'draft') {
          this.editingArticleId.set(saved._id);
          this.editingArticleStatus.set('draft');
          this.listTab.set('drafts');
          this.feedbackMsg.set('Saved to Drafts. Only staff can see this until you publish it.');
        } else {
          this.resetEditor(false);
          this.listTab.set('published');
          this.feedbackMsg.set('Article published live to the Kilimo Coffee news feed!');
        }
      },
      error: (err) => {
        this.submittingMode.set(null);
        this.errorMsg.set(err.error?.message || 'Could not save article. Please try again.');
      }
    });
  }

  editArticle(article: NewsArticleRecord): void {
    this.feedbackMsg.set('');
    this.errorMsg.set('');
    this.editingArticleId.set(article._id);
    this.editingArticleStatus.set(article.status || 'published');
    this.form = {
      title: article.title,
      category: article.category || 'Market Report',
      readTime: article.readTime || '',
      image: article.image || '',
      content: article.content || ''
    };
    this.onFormFieldChange();
    if (isPlatformBrowser(this.platformId)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  publishDraftNow(article: NewsArticleRecord): void {
    if (this.submittingMode() !== null) return;
    if (!article.content || !article.content.trim()) {
      this.editArticle(article);
      this.errorMsg.set('Add article body content before publishing this draft.');
      return;
    }

    this.submittingMode.set('published');
    this.http
      .put<NewsArticleRecord>(`${this.auth.getApiBase()}/news/${article._id}`, {
        status: 'published'
      })
      .subscribe({
        next: (updated) => {
          this.submittingMode.set(null);
          this.allArticles.update((list) =>
            list.map((a) => (a._id === article._id ? updated : a))
          );
          if (this.editingArticleId() === article._id) {
            this.resetEditor(false);
          }
          this.listTab.set('published');
          this.feedbackMsg.set(`"${updated.title}" is now published live.`);
        },
        error: (err) => {
          this.submittingMode.set(null);
          this.errorMsg.set(err.error?.message || 'Failed to publish draft.');
        }
      });
  }

  deleteArticle(article: NewsArticleRecord): void {
    const label = article.status === 'draft' ? 'draft' : 'published article';
    if (!confirm(`Delete ${label} "${article.title}"?`)) return;

    this.http.delete(`${this.auth.getApiBase()}/news/${article._id}`).subscribe({
      next: () => {
        this.allArticles.update((list) => list.filter((a) => a._id !== article._id));
        if (this.editingArticleId() === article._id) {
          this.resetEditor(true);
        }
        this.feedbackMsg.set(`Deleted ${label}.`);
      },
      error: (err) => this.errorMsg.set(err.error?.message || 'Could not delete article.')
    });
  }

  resetEditor(clearAlerts = true): void {
    this.editingArticleId.set(null);
    this.editingArticleStatus.set(null);
    this.form = {
      title: '',
      category: 'Market Report',
      readTime: '',
      image: '',
      content: ''
    };
    this.clearLocalAutoSave();
    if (clearAlerts) {
      this.feedbackMsg.set('');
      this.errorMsg.set('');
    }
  }
}
